(function () {
  const $ = (id) => document.getElementById(id);

  const STAGE_INDEX = {
    loading: 0, 'confirm-booking': 0,
    consent: 1,
    roster: 2, capture: 2, 'confirm-passport': 2,
    done: 3,
  };

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  function showScreen(name) {
    document.querySelectorAll('.screen').forEach((el) => {
      el.classList.toggle('active', el.dataset.screen === name);
    });
    const stage = STAGE_INDEX[name] ?? 0;
    document.querySelectorAll('.progress .step').forEach((el, i) => {
      el.classList.toggle('active', i === stage);
      el.classList.toggle('done', i < stage);
    });
    window.scrollTo(0, 0);
  }

  function showFatalError(html) {
    document.body.innerHTML =
      `<div style="padding:40px 24px;text-align:center;font-family:-apple-system,sans-serif;">${html}</div>`;
  }

  // ---------- 모달 (네이티브 alert 대체) ----------
  function showModal(title, body) {
    $('modalTitle').textContent = title;
    $('modalBody').textContent = body;
    $('modalOverlay').classList.remove('hidden');
  }
  function hideModal() { $('modalOverlay').classList.add('hidden'); }

  function bindModal() {
    $('modalClose').addEventListener('click', hideModal);
    $('modalOverlay').addEventListener('click', (e) => { if (e.target === $('modalOverlay')) hideModal(); });
  }

  // ---------- 0. 초기 로딩 ----------
  async function init() {
    bindModal();
    bindConfirmBookingScreen();
    bindConsentScreen();
    bindRosterScreen();
    bindCaptureScreen();
    bindConfirmPassportScreen();

    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (!token) {
      return showFatalError('유효한 접속 링크가 아닙니다.<br>담당 여행사에 링크를 다시 요청해 주세요.');
    }
    AppState.token = token;

    try {
      const result = await Api.getBooking(token);
      AppState.booking = result.booking;
      AppState.roster = result.roster;
      renderBookingConfirm();
      if (result.allSubmitted) {
        showScreen('done');
      } else {
        showScreen('confirm-booking');
      }
    } catch (err) {
      showFatalError(escapeHtml(err.message));
    }
  }

  // ---------- 1. 예약자 정보 확인 ----------
  function renderBookingConfirm() {
    const b = AppState.booking;
    const parts = [b.eventName, b.route, b.departureDate ? `출발 ${b.departureDate}` : null].filter(Boolean);
    $('eventSummary').textContent = parts.join(' · ') || '예약 정보';
    $('cb_leadName').textContent = b.leadName || '-';
    $('cb_leadPhone').textContent = b.leadPhone || '-';
    $('cb_partySize').textContent = b.partySize ? `${b.partySize}명` : '-';
    $('cb_cabinType').textContent = b.cabinType || '-';
    $('cb_agency').textContent = [b.agencyName, b.groupName].filter(Boolean).join(' / ') || '-';

    $('cb_rosterList').innerHTML = AppState.roster.length
      ? AppState.roster
          .map((r) => `<div class="roster-preview-row"><span><span class="seq">${r.seq}.</span>${escapeHtml(r.koreanName)}</span></div>`)
          .join('')
      : '<div class="roster-preview-row">등록된 명단이 없습니다.</div>';
  }

  function bindConfirmBookingScreen() {
    $('btnBookingConfirm').addEventListener('click', () => showScreen('consent'));
    $('btnBookingWrong').addEventListener('click', () => {
      showModal(
        '예약 정보 확인 필요',
        '표시된 정보가 실제 예약과 다르면 여권을 제출하지 마시고, 담당 여행사로 먼저 연락해 정보를 수정해 주세요.',
      );
    });
  }

  // ---------- 2. 동의 ----------
  function bindConsentScreen() {
    const checkbox = $('consentCheckbox');
    const nextBtn = $('btnConsentNext');
    checkbox.addEventListener('change', () => { nextBtn.disabled = !checkbox.checked; });

    $('policyLink').addEventListener('click', (e) => {
      e.preventDefault();
      showModal(
        '개인정보 수집·이용 안내',
        '수집 항목: 성명, 생년월일, 성별, 국적, 여권번호, 여권 발급일/만료일, 여권 사진, 건강 특이사항(선택)\n\n' +
          '수집 목적: 크루즈 승선 수속 및 예약 확인\n\n' +
          '보유 기간: 여행 종료 후 관련 법령이 정한 기간까지, 여권 원본 사진은 암호화 보관 후 자동 파기\n\n' +
          '제3자 제공: 승선 수속을 위해 선사에 필요한 범위 내에서만 제공\n\n' +
          '처리 위탁: OCR 인식(네이버클라우드), 데이터 관리(Notion)',
      );
    });

    nextBtn.addEventListener('click', () => {
      AppState.consent.agreed = true;
      AppState.consent.agreedAt = new Date().toISOString();
      renderRosterChecklist();
      showScreen('roster');
    });
  }

  // ---------- 3. 명단 체크리스트 ----------
  function renderRosterChecklist() {
    const list = $('rosterChecklist');
    list.innerHTML = AppState.roster
      .map((r) => {
        const statusClass = r.submitted ? (r.matchStatus === 'unmatched' ? 'unmatched' : 'done') : 'pending';
        const statusText = r.submitted ? (r.matchStatus === 'unmatched' ? '확인 필요' : '완료') : '대기';
        return `<div class="roster-item" data-roster-id="${r.id}">
          <span class="roster-item-name">${escapeHtml(r.koreanName)}</span>
          <span class="roster-item-status ${statusClass}">${statusText}</span>
          <span class="roster-item-chevron">›</span>
        </div>`;
      })
      .join('');

    list.querySelectorAll('.roster-item').forEach((el) => {
      el.addEventListener('click', () => {
        const roster = AppState.roster.find((r) => r.id === el.dataset.rosterId);
        if (roster) startCaptureFor({ rosterId: roster.isExtra ? null : roster.id, name: roster.koreanName });
      });
    });

    const requiredRoster = AppState.roster.filter((r) => !r.isExtra);
    const allDone = requiredRoster.length > 0 && requiredRoster.every((r) => r.submitted);
    $('btnRosterDone').disabled = !allDone;
  }

  function bindRosterScreen() {
    $('btnAddExtra').addEventListener('click', () => {
      $('extraNameInput').value = '';
      $('extraNameOverlay').classList.remove('hidden');
      $('extraNameInput').focus();
    });
    $('extraNameCancel').addEventListener('click', () => $('extraNameOverlay').classList.add('hidden'));
    $('extraNameConfirm').addEventListener('click', () => {
      const name = $('extraNameInput').value.trim();
      if (!name) return;
      $('extraNameOverlay').classList.add('hidden');
      startCaptureFor({ rosterId: null, name });
    });
    $('btnRosterDone').addEventListener('click', () => showScreen('done'));
  }

  // ---------- 4. 촬영/업로드 ----------
  function resetCaptureUI() {
    $('fileInputCamera').value = '';
    $('fileInputUpload').value = '';
    $('capturePreview').classList.add('hidden');
    $('capturePlaceholder').classList.remove('hidden');
    $('btnRetake').style.display = 'none';
    $('ocrStatus').classList.add('hidden');
    $('btnCaptureNext').disabled = true;
  }

  function startCaptureFor(target) {
    AppState.currentTarget = target;
    resetPassportDraft();
    resetCaptureUI();
    $('captureTargetTitle').textContent = `${target.name}님의 여권`;
    showScreen('capture');
  }

  function bindCaptureScreen() {
    const cameraInput = $('fileInputCamera');
    const uploadInput = $('fileInputUpload');
    const preview = $('capturePreview');
    const placeholder = $('capturePlaceholder');
    const status = $('ocrStatus');
    const nextBtn = $('btnCaptureNext');
    const retakeBtn = $('btnRetake');

    $('btnOpenCamera').addEventListener('click', () => cameraInput.click());
    $('btnOpenUpload').addEventListener('click', () => uploadInput.click());
    $('btnBackToRosterFromCapture').addEventListener('click', () => {
      renderRosterChecklist();
      showScreen('roster');
    });

    async function handleFileSelected(file) {
      if (!file) return;

      preview.src = URL.createObjectURL(file);
      preview.classList.remove('hidden');
      placeholder.classList.add('hidden');
      retakeBtn.style.display = 'block';
      nextBtn.disabled = true;

      status.classList.remove('hidden');
      status.innerHTML = '<span class="spinner"></span><span>여권 정보를 인식하는 중입니다…</span>';

      try {
        const result = await Api.ocr(AppState.token, file);
        AppState.imageStorageKey = result.imageStorageKey;
        AppState.validation = result.validation;
        Object.assign(AppState.passport, result.passport);
        if (!AppState.passport.koreanName) AppState.passport.koreanName = AppState.currentTarget.name;

        status.innerHTML = '<span>✅ 인식이 완료되었습니다. 다음 화면에서 내용을 확인해 주세요.</span>';
        nextBtn.disabled = false;
      } catch (err) {
        status.innerHTML = `<span>⚠️ ${escapeHtml(err.message)} 다시 촬영하거나 다른 사본을 업로드해 주세요.</span>`;
        nextBtn.disabled = true;
      }
    }

    cameraInput.addEventListener('change', () => handleFileSelected(cameraInput.files[0]));
    uploadInput.addEventListener('change', () => handleFileSelected(uploadInput.files[0]));
    retakeBtn.addEventListener('click', () => resetCaptureUI());

    nextBtn.addEventListener('click', () => {
      fillConfirmPassportForm();
      showScreen('confirm-passport');
    });
  }

  // ---------- 5. OCR 결과 확인/수정 ----------
  function fillConfirmPassportForm() {
    const p = AppState.passport;
    $('f_koreanName').value = p.koreanName || '';
    $('f_surname').value = p.surname || '';
    $('f_givenNames').value = p.givenNames || '';
    $('f_sex').value = p.sex || 'F';
    $('f_dob').value = p.dateOfBirth || '';
    $('f_nationality').value = p.nationality || '';
    $('f_passportNumber').value = p.passportNumber || '';
    $('f_issueDate').value = p.dateOfIssue || '';
    $('f_expiryDate').value = p.dateOfExpiry || '';
    $('f_medicalNotes').value = AppState.medicalNotes || '';

    const v = AppState.validation;
    const issueDateNeedsReview = v?.dateOfIssueSource && v.dateOfIssueSource !== 'template';
    $('field_issueDate').classList.toggle('needs-review', Boolean(issueDateNeedsReview));
    $('issueDateBadge').classList.toggle('hidden', !issueDateNeedsReview);

    const banner = $('validationBanner');
    const messages = [];
    if (v?.mrzChecksum && !v.mrzChecksum.allValid) {
      messages.push('여권 인식 정확도가 낮습니다. 각 항목을 실제 여권과 대조해 주세요.');
    }
    if (v?.dateOfIssueSource === 'not-found') {
      messages.push('발급일을 자동으로 인식하지 못했습니다. 여권을 보고 직접 입력해 주세요.');
    } else if (v?.dateOfIssueSource === 'anchor-fallback') {
      messages.push('발급일 인식 신뢰도가 낮습니다. 아래 발급일 항목을 여권과 꼭 대조해 주세요.');
    }
    if (v?.issueDate && !v.issueDate.valid) {
      messages.push(...v.issueDate.errors);
    }
    if (messages.length) {
      banner.textContent = messages.join(' ');
      banner.className = 'banner warn';
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }

  function bindConfirmPassportScreen() {
    $('btnConfirmSubmit').addEventListener('click', async () => {
      const p = AppState.passport;
      p.koreanName = $('f_koreanName').value.trim();
      p.surname = $('f_surname').value.trim().toUpperCase();
      p.givenNames = $('f_givenNames').value.trim().toUpperCase();
      p.sex = $('f_sex').value;
      p.dateOfBirth = $('f_dob').value;
      p.nationality = $('f_nationality').value.trim().toUpperCase();
      p.passportNumber = $('f_passportNumber').value.trim().toUpperCase();
      p.dateOfIssue = $('f_issueDate').value;
      p.dateOfExpiry = $('f_expiryDate').value;
      AppState.medicalNotes = $('f_medicalNotes').value.trim();

      if (!p.koreanName || !p.surname || !p.givenNames || !p.passportNumber || !p.dateOfBirth || !p.dateOfIssue || !p.dateOfExpiry) {
        showModal('필수 항목 누락', '필수 항목을 모두 입력해 주세요.');
        return;
      }
      if (new Date(p.dateOfIssue) >= new Date(p.dateOfExpiry)) {
        showModal('날짜 확인 필요', '발급일이 만료일보다 늦을 수 없습니다.');
        return;
      }

      const btn = $('btnConfirmSubmit');
      btn.disabled = true;
      btn.textContent = '제출 중…';
      try {
        const result = await Api.submit({
          token: AppState.token,
          imageStorageKey: AppState.imageStorageKey,
          passport: p,
          rosterId: AppState.currentTarget.rosterId,
          medicalNotes: AppState.medicalNotes || undefined,
          consent: AppState.consent,
        });

        const rosterItem = AppState.currentTarget.rosterId
          ? AppState.roster.find((r) => r.id === AppState.currentTarget.rosterId)
          : null;
        if (rosterItem) {
          rosterItem.submitted = true;
          rosterItem.matchStatus = result.matchStatus;
        } else {
          AppState.roster.push({
            id: `extra-${Date.now()}`,
            seq: AppState.roster.length + 1,
            koreanName: p.koreanName,
            submitted: true,
            matchStatus: 'extra',
            isExtra: true,
          });
        }

        if (result.matchStatus === 'unmatched') {
          showModal(
            '명단과 다른 이름으로 인식됨',
            '선택하신 명단 이름과 여권에서 확인한 이름이 다릅니다. 담당 여행사가 다시 확인할 예정이니, 본인 여권이 맞는지 한 번 더 확인해 주세요.',
          );
        }

        renderRosterChecklist();
        showScreen(result.allSubmitted ? 'done' : 'roster');
      } catch (err) {
        showModal('제출 실패', err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '이 정보로 제출';
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
