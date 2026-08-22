// 화면 간 공유되는 상태. 서버 제출 전까지는 메모리에만 존재하며,
// 새로고침 시 초기화되도록 의도적으로 localStorage/sessionStorage에 저장하지 않는다.
// (여권 이미지·번호 등 민감정보를 브라우저 저장소에 남기지 않기 위함)
const AppState = {
  token: null,
  booking: null,       // { id, eventName, route, departureDate, leadName, leadPhone, partySize, cabinType, agencyName, groupName }
  roster: [],           // [{ id, seq, koreanName, roomingGroup, submitted, matchStatus }]

  // 현재 촬영/제출 대상. rosterId가 있으면 사전 명단 인원, null이면 "명단에 없는 인원"
  currentTarget: { rosterId: null, name: '' },

  imageStorageKey: null,
  passport: {
    koreanName: '', surname: '', givenNames: '', sex: 'F',
    dateOfBirth: '', nationality: '', passportNumber: '',
    dateOfIssue: '', dateOfExpiry: '',
  },
  medicalNotes: '',
  validation: null,
  consent: { agreed: false, agreedAt: null, policyVersion: '2026-08-21' },
};

function resetPassportDraft() {
  AppState.imageStorageKey = null;
  AppState.passport = {
    koreanName: '', surname: '', givenNames: '', sex: 'F',
    dateOfBirth: '', nationality: '', passportNumber: '',
    dateOfIssue: '', dateOfExpiry: '',
  };
  AppState.medicalNotes = '';
  AppState.validation = null;
}
