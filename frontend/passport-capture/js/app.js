(function () {
  const SCREENS = ['consent', 'capture', 'confirm', 'contact', 'review', 'done'];
  let currentIndex = 0;

  const $ = (id) => document.getElementById(id);

  // 토큰 payload는 한글(에이전시명/그룹명)을 포함하므로 UTF-8로 디코딩해야 한다.
  // atob()는 바이트를 Latin-1 문자열로 반환하므로 그대로 JSON.parse하면 한글이 깨진다.
  function base64UrlDecodeUtf8(base64url) {
    const std = base64url.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(std);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  }

  function showScreen(name) {
    currentIndex = SCREENS.indexOf(name);
    document.querySelectorAll('.screen').forEach((el) => {
      el.classList.toggle('active', el.dataset.screen === name);
    });
    document.querySelectorAll('.progress .step').forEach((el, i) => {
      el.classList.toggle('active', i === currentIndex);
      el.classList.toggle('done', i < currentIndex);
    });
    window.scrollTo(0, 0);
  }

  function init() {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (!token) {
      document.body.innerHTML =
        '<div style="padding:40px 24px;text-align:center;font-family:-apple-system,sans-serif;">' +
        '유효한 접속 링크가 아닙니다.<br>담당 여행사에 링크를 다시 요청해 주세요.</div>';
      return;
    }
    AppState.uploadToken = token;

    let payload = null;
    try {
      const [payloadB64] = token.split('.');
      payload = JSON.parse(base64UrlDecodeUtf8(payloadB64));
    } catch {
      payload = null;
    }
    if (payload) {
      AppState.prefill = payload;
      $('agencyNameLabel').textContent = payload.agencyName || '더웨이브코리아';
    }

    bindConsentScreen();
    bindCaptureScreen();
    bindConfirmScreen();
    bindContactScreen();
    bindReviewScreen();

    showScreen('consent');
  }

  // 1) 동의
  function bindConsentScreen() {
    const checkbox = $('consentCheckbox');
    const nextBtn = $('btnConsentNext');
    checkbox.addEventListener('change', () => {
      nextBtn.disabled = !checkbox.checked;
    });
    $('policyLink').addEventListener('click', (e) => {
      e.preventDefault();
      alert(
        '[개인정보 수집·이용 안내]\n\n' +
          '수집 항목: 성명, 생년월일, 성별, 국적, 여권번호, 여권 발급일/만료일, 여권 사진, 휴대폰번호, 일행/루밍 정보\n' +
          '수집 목적: 크루즈 승선 수속 및 예약 확인\n' +
          '보유 기간: 여행 종료 후 관련 법령이 정한 기간까지, 여권 원본 사진은 암호화 보관 후 자동 파기\n' +
          '제3자 제공: 승선 수속을 위해 선사에 필요한 범위 내에서만 제공\n' +
          '처리 위탁: OCR 인식(네이버클라우드), 데이터 관리(Notion)',
      );
    });
    nextBtn.addEventListener('click', () => {
      AppState.consent.agreed = true;
      AppState.consent.agreedAt = new Date().toISOString();
      showScreen('capture');
    });
  }

  // 2) 촬영/업로드 + OCR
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

    async function handleFileSelected(file) {
      if (!file) return;
      AppState.imageFile = file;

      preview.src = URL.createObjectURL(file);
      preview.classList.remove('hidden');
      placeholder.classList.add('hidden');
      retakeBtn.style.display = 'block';
      nextBtn.disabled = true;

      status.classList.remove('hidden');
      status.innerHTML = '<span class="spinner"></span><span>여권 정보를 인식하는 중입니다…</span>';

      try {
        const result = await Api.ocr(AppState.uploadToken, file);
        AppState.imageStorageKey = result.imageStorageKey;
        AppState.validation = result.validation;
        Object.assign(AppState.passport, result.passport);

        status.innerHTML = '<span>✅ 인식이 완료되었습니다. 다음 화면에서 내용을 확인해 주세요.</span>';
        nextBtn.disabled = false;
      } catch (err) {
        status.innerHTML = `<span>⚠️ ${err.message} 다시 촬영하거나 다른 사본을 업로드해 주세요.</span>`;
        nextBtn.disabled = true;
      }
    }

    cameraInput.addEventListener('change', () => handleFileSelected(cameraInput.files[0]));
    uploadInput.addEventListener('change', () => handleFileSelected(uploadInput.files[0]));

    retakeBtn.addEventListener('click', () => {
      cameraInput.value = '';
      uploadInput.value = '';
      preview.classList.add('hidden');
      placeholder.classList.remove('hidden');
      retakeBtn.style.display = 'none';
      status.classList.add('hidden');
      nextBtn.disabled = true;
    });

    nextBtn.addEventListener('click', () => {
      fillConfirmForm();
      showScreen('confirm');
    });
  }

  // 3) OCR 결과 확인/수정
  function fillConfirmForm() {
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

    // 발급일은 MRZ에 없어 OCR 신뢰도가 가장 낮은 필드다. template(벤더가 직접 인식)이
    // 아니면(라벨 주변 추정/인식 실패) 사용자가 반드시 실물 여권과 대조하도록 강조 표시한다.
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

  function bindConfirmScreen() {
    $('btnConfirmNext').addEventListener('click', () => {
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

      if (!p.surname || !p.givenNames || !p.passportNumber || !p.dateOfBirth || !p.dateOfIssue || !p.dateOfExpiry) {
        alert('필수 항목을 모두 입력해 주세요.');
        return;
      }
      if (new Date(p.dateOfIssue) >= new Date(p.dateOfExpiry)) {
        alert('발급일이 만료일보다 늦을 수 없습니다.');
        return;
      }

      $('f_groupNo').value = AppState.prefill.groupNo || '';
      showScreen('contact');
    });
  }

  // 4) 연락처 + 일행/루밍
  function bindContactScreen() {
    $('btnContactNext').addEventListener('click', () => {
      const c = AppState.contact;
      c.phone = $('f_phone').value.trim();
      c.groupNo = $('f_groupNo').value.trim();
      c.roomingGroup = $('f_roomingGroup').value.trim();
      c.cabinType = $('f_cabinType').value.trim();
      c.maxOccupancy = $('f_maxOccupancy').value.trim();
      c.medicalNotes = $('f_medicalNotes').value.trim();

      if (!/^01[0-9]-?\d{3,4}-?\d{4}$/.test(c.phone)) {
        alert('휴대폰 번호 형식을 확인해 주세요. (예: 010-1234-5678)');
        return;
      }

      renderReview();
      showScreen('review');
    });
  }

  // 5) 최종 확인
  function renderReview() {
    const p = AppState.passport;
    const c = AppState.contact;
    const rows = [
      ['한글 성명', p.koreanName || '-'],
      ['영문 성명', `${p.surname} ${p.givenNames}`],
      ['성별', p.sex === 'F' ? '여성' : '남성'],
      ['생년월일', p.dateOfBirth],
      ['국적', p.nationality],
      ['여권번호', p.passportNumber],
      ['발급일', p.dateOfIssue],
      ['만료일', p.dateOfExpiry],
      ['휴대폰', c.phone],
      ['일행 그룹', c.groupNo || '-'],
      ['루밍 그룹', c.roomingGroup || '-'],
      ['희망 캐빈', c.cabinType || '-'],
      ['객실 정원', c.maxOccupancy || '-'],
    ];
    $('reviewList').innerHTML = rows
      .map(
        ([label, value]) =>
          `<div class="review-row"><span class="label">${label}</span><span class="value">${escapeHtml(String(value))}</span></div>`,
      )
      .join('');
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function bindReviewScreen() {
    $('btnSubmit').addEventListener('click', async () => {
      const btn = $('btnSubmit');
      btn.disabled = true;
      btn.textContent = '제출 중…';
      try {
        await Api.submit({
          uploadToken: AppState.uploadToken,
          imageStorageKey: AppState.imageStorageKey,
          passport: AppState.passport,
          contact: {
            ...AppState.contact,
            groupNo: AppState.contact.groupNo || undefined,
            roomingGroup: AppState.contact.roomingGroup || undefined,
            maxOccupancy: AppState.contact.maxOccupancy || undefined,
          },
          consent: AppState.consent,
        });
        showScreen('done');
      } catch (err) {
        alert(err.message);
        btn.disabled = false;
        btn.textContent = '제출하기';
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
