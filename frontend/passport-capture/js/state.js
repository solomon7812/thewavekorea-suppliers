// 화면 간 공유되는 상태. 서버 제출 전까지는 메모리에만 존재하며,
// 새로고침 시 초기화되도록 의도적으로 localStorage/sessionStorage에 저장하지 않는다.
// (여권 이미지·번호 등 민감정보를 브라우저 저장소에 남기지 않기 위함)
const AppState = {
  uploadToken: null,
  prefill: { agencyName: '', groupName: '', groupNo: null },
  imageStorageKey: null,
  imageFile: null,
  passport: {
    koreanName: '', surname: '', givenNames: '', sex: 'F',
    dateOfBirth: '', nationality: '', passportNumber: '',
    dateOfIssue: '', dateOfExpiry: '',
  },
  contact: {
    phone: '', groupNo: '', roomingGroup: '', cabinType: '',
    maxOccupancy: '', medicalNotes: '',
  },
  consent: { agreed: false, agreedAt: null, policyVersion: '2026-08-21' },
  validation: null,
};
