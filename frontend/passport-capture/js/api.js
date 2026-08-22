// 배포 시 백엔드 API 오리진으로 교체하세요. 같은 오리진에서 서빙한다면 빈 문자열로 둡니다.
const API_BASE = '';

const Api = {
  async getBooking(token) {
    const res = await fetch(`${API_BASE}/api/booking/${encodeURIComponent(token)}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || '예약 정보를 불러오지 못했습니다.');
    return json;
  },

  async ocr(token, imageFile) {
    const form = new FormData();
    form.append('token', token);
    form.append('passportImage', imageFile);

    const res = await fetch(`${API_BASE}/api/passport/ocr`, {
      method: 'POST',
      body: form,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'OCR 처리에 실패했습니다.');
    return json;
  },

  async submit(payload) {
    const res = await fetch(`${API_BASE}/api/passport/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || '제출에 실패했습니다.');
    return json;
  },
};
