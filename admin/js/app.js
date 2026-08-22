(function () {
  const $ = (id) => document.getElementById(id);

  if (!window.supabase) {
    document.body.innerHTML =
      '<div style="padding:40px 24px;text-align:center;font-family:-apple-system,sans-serif;">' +
      'Supabase 라이브러리를 불러오지 못했습니다.<br>네트워크 연결을 확인하고 새로고침해 주세요.</div>';
    return;
  }
  const supa = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);

  let currentEventId = null;
  let rosterRowCount = 0;

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  function showView(name) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === name));
    window.scrollTo(0, 0);
  }

  const EVENT_STATUS_LABEL = { recruiting: '모집중', closed: '마감', completed: '완료' };
  const BOOKING_STATUS_LABEL = { draft: '작성중', link_sent: '링크발송', collecting: '수집중', completed: '완료' };

  async function getSession() {
    const { data } = await supa.auth.getSession();
    return data.session;
  }

  async function apiFetch(path, options = {}) {
    const session = await getSession();
    if (!session) throw new Error('로그인이 만료되었습니다. 새로고침 후 다시 로그인해 주세요.');
    const res = await fetch(`${CONFIG.API_BASE_URL}${path}`, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${session.access_token}`,
      },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || '요청이 실패했습니다.');
    return json;
  }

  // ---------- 로그인 ----------
  function bindLogin() {
    $('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('btnLogin').disabled = true;
      $('loginError').classList.add('hidden');
      const { data, error } = await supa.auth.signInWithPassword({
        email: $('loginEmail').value.trim(),
        password: $('loginPassword').value,
      });
      $('btnLogin').disabled = false;
      if (error) {
        $('loginError').textContent = '로그인에 실패했습니다. 이메일/비밀번호를 확인해 주세요.';
        $('loginError').classList.remove('hidden');
        return;
      }
      onLoggedIn(data.session);
    });

    $('btnLogout').addEventListener('click', async () => {
      await supa.auth.signOut();
      location.reload();
    });

    $('brandHome').addEventListener('click', async () => {
      if (await getSession()) showView('events');
    });
  }

  function onLoggedIn(session) {
    $('userBar').classList.remove('hidden');
    $('userEmail').textContent = session.user.email;
    showView('events');
    loadEvents();
  }

  // ---------- 행사 목록 ----------
  function bindEvents() {
    $('btnNewEvent').addEventListener('click', () => {
      $('eventForm').reset();
      $('eventFormError').classList.add('hidden');
      showView('event-create');
    });
    $('btnCancelEventCreate').addEventListener('click', () => showView('events'));
  }

  async function loadEvents() {
    const tbody = $('eventsTableBody');
    tbody.innerHTML = '';
    const { data: events, error } = await supa
      .from('events')
      .select('*')
      .order('departure_date', { ascending: false });

    if (error) {
      alert('행사 목록을 불러오지 못했습니다: ' + error.message);
      return;
    }
    $('eventsEmpty').classList.toggle('hidden', events.length > 0);

    for (const ev of events) {
      const { count } = await supa.from('bookings').select('id', { count: 'exact', head: true }).eq('event_id', ev.id);
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${escapeHtml(ev.name)}</td>
        <td>${escapeHtml(ev.route || '-')}</td>
        <td>${escapeHtml(ev.departure_date)}</td>
        <td><span class="badge ${ev.status}">${EVENT_STATUS_LABEL[ev.status] || ev.status}</span></td>
        <td>${count ?? 0}건</td>
        <td></td>
      `;
      tr.addEventListener('click', () => openEventDetail(ev));
      tbody.appendChild(tr);
    }
  }

  // ---------- 행사 생성 ----------
  function bindEventCreate() {
    $('eventForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('btnSaveEvent').disabled = true;
      $('eventFormError').classList.add('hidden');
      try {
        let fareSheetPath = null;
        const file = $('ev_fareFile').files[0];
        if (file) {
          const path = `fare-sheets/${Date.now()}-${file.name}`;
          const { error: upErr } = await supa.storage.from('erp-files').upload(path, file, { upsert: false });
          if (upErr) throw new Error('요금표 업로드 실패: ' + upErr.message);
          fareSheetPath = path;
        }

        const { error } = await supa.from('events').insert({
          name: $('ev_name').value.trim(),
          ship_name: $('ev_ship').value.trim() || null,
          route: $('ev_route').value.trim() || null,
          departure_date: $('ev_departure').value,
          return_date: $('ev_return').value || null,
          capacity: $('ev_capacity').value ? Number($('ev_capacity').value) : null,
          fare_sheet_url: fareSheetPath,
        });
        if (error) throw new Error(error.message);

        showView('events');
        loadEvents();
      } catch (err) {
        $('eventFormError').textContent = err.message;
        $('eventFormError').classList.remove('hidden');
      } finally {
        $('btnSaveEvent').disabled = false;
      }
    });
  }

  // ---------- 행사 상세 + 예약 목록 ----------
  function bindEventDetail() {
    $('btnBackToEvents').addEventListener('click', () => showView('events'));
    $('btnNewBooking').addEventListener('click', () => {
      resetBookingForm();
      showView('booking-create');
    });
  }

  async function openEventDetail(ev) {
    currentEventId = ev.id;
    $('eventDetailName').textContent = ev.name;
    const range = ev.return_date ? `${ev.departure_date} ~ ${ev.return_date}` : `출발 ${ev.departure_date}`;
    $('eventDetailMeta').textContent = `${ev.route || '항로 미입력'} · ${range} · 정원 ${ev.capacity ?? '-'}`;
    showView('event-detail');
    await loadBookings(ev.id);
  }

  async function loadBookings(eventId) {
    const tbody = $('bookingsTableBody');
    tbody.innerHTML = '';
    const { data: bookings, error } = await supa
      .from('bookings')
      .select('*')
      .eq('event_id', eventId)
      .order('created_at', { ascending: false });

    if (error) {
      alert('예약 목록을 불러오지 못했습니다: ' + error.message);
      return;
    }
    $('bookingsEmpty').classList.toggle('hidden', bookings.length > 0);

    for (const bk of bookings) {
      const { count: rosterCount } = await supa
        .from('booking_roster')
        .select('id', { count: 'exact', head: true })
        .eq('booking_id', bk.id);
      const { count: submittedCount } = await supa
        .from('passengers')
        .select('id', { count: 'exact', head: true })
        .eq('booking_id', bk.id)
        .not('roster_id', 'is', null);

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${escapeHtml(bk.lead_name)}</td>
        <td>${escapeHtml(bk.lead_phone)}</td>
        <td>${bk.party_size}명</td>
        <td>${escapeHtml(bk.agency_name || '-')}</td>
        <td><span class="badge ${bk.status}">${BOOKING_STATUS_LABEL[bk.status] || bk.status}</span></td>
        <td><span class="progress-pill"><strong>${submittedCount ?? 0}</strong> / ${rosterCount ?? 0}</span></td>
        <td><button type="button" class="btn-text btn-issue-link" data-booking-id="${bk.id}">링크 발급</button></td>
      `;
      tbody.appendChild(tr);
    }

    tbody.querySelectorAll('.btn-issue-link').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        btn.disabled = true;
        try {
          await issueLinkForBooking(btn.dataset.bookingId);
        } catch (err) {
          alert(err.message);
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  async function issueLinkForBooking(bookingId) {
    const { url } = await apiFetch(`/api/admin/bookings/${bookingId}/link`, { method: 'POST' });
    await supa.from('bookings').update({ status: 'link_sent' }).eq('id', bookingId);
    $('issuedLinkInput').value = url;
    showView('booking-done');
  }

  // ---------- 예약(레이블) 생성 ----------
  function addRosterRow(name = '', roomingGroup = '') {
    rosterRowCount += 1;
    const row = document.createElement('div');
    row.className = 'roster-row';
    row.innerHTML = `
      <span class="seq">${rosterRowCount}</span>
      <input type="text" class="roster-name" placeholder="한글 성명">
      <input type="number" class="rooming-input" placeholder="루밍그룹" inputmode="numeric">
      <button type="button" class="btn-remove" aria-label="삭제">×</button>
    `;
    row.querySelector('.roster-name').value = name;
    row.querySelector('.rooming-input').value = roomingGroup;
    row.querySelector('.btn-remove').addEventListener('click', () => {
      row.remove();
      renumberRosterRows();
    });
    $('rosterRows').appendChild(row);
  }

  function renumberRosterRows() {
    const rows = $('rosterRows').querySelectorAll('.roster-row');
    rosterRowCount = rows.length;
    rows.forEach((row, i) => {
      row.querySelector('.seq').textContent = i + 1;
    });
  }

  function resetBookingForm() {
    $('bookingForm').reset();
    $('bookingFormError').classList.add('hidden');
    $('rosterRows').innerHTML = '';
    rosterRowCount = 0;
    addRosterRow();
  }

  function bindBookingCreate() {
    $('btnBackToEventDetail').addEventListener('click', () => showView('event-detail'));
    $('btnCancelBookingCreate').addEventListener('click', () => showView('event-detail'));
    $('btnAddRosterRow').addEventListener('click', () => addRosterRow());

    $('bookingForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('btnSaveBooking').disabled = true;
      $('bookingFormError').classList.add('hidden');
      try {
        const roster = Array.from($('rosterRows').querySelectorAll('.roster-row'))
          .map((row, i) => ({
            seq: i + 1,
            korean_name: row.querySelector('.roster-name').value.trim(),
            rooming_group: row.querySelector('.rooming-input').value
              ? Number(row.querySelector('.rooming-input').value)
              : null,
          }))
          .filter((r) => r.korean_name);

        if (roster.length === 0) {
          throw new Error('한글 명단을 최소 1명 이상 입력해 주세요.');
        }

        const { data: booking, error: bkErr } = await supa
          .from('bookings')
          .insert({
            event_id: currentEventId,
            agency_name: $('bk_agency').value.trim() || null,
            group_name: $('bk_group').value.trim() || null,
            lead_name: $('bk_leadName').value.trim(),
            lead_phone: $('bk_leadPhone').value.trim(),
            party_size: Number($('bk_partySize').value),
            cabin_type: $('bk_cabinType').value.trim() || null,
            rooming_note: $('bk_roomingNote').value.trim() || null,
          })
          .select()
          .single();
        if (bkErr) throw new Error(bkErr.message);

        const { error: rosterErr } = await supa
          .from('booking_roster')
          .insert(roster.map((r) => ({ ...r, booking_id: booking.id })));
        if (rosterErr) throw new Error(rosterErr.message);

        await issueLinkForBooking(booking.id);
      } catch (err) {
        $('bookingFormError').textContent = err.message;
        $('bookingFormError').classList.remove('hidden');
      } finally {
        $('btnSaveBooking').disabled = false;
      }
    });
  }

  // ---------- 링크 발급 완료 ----------
  function bindBookingDone() {
    $('btnCopyLink').addEventListener('click', async () => {
      await navigator.clipboard.writeText($('issuedLinkInput').value);
      $('btnCopyLink').textContent = '복사됨';
      setTimeout(() => { $('btnCopyLink').textContent = '복사'; }, 1500);
    });
    $('btnBackToEventFromDone').addEventListener('click', () => {
      showView('event-detail');
      loadBookings(currentEventId);
    });
  }

  async function init() {
    bindLogin();
    bindEvents();
    bindEventCreate();
    bindEventDetail();
    bindBookingCreate();
    bindBookingDone();

    const session = await getSession();
    if (session) {
      onLoggedIn(session);
    } else {
      showView('login');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
