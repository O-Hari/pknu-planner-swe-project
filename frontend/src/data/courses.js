// 강의 데이터는 백엔드(/api/v1/sections)에서 불러온다. → App.jsx, utils/time.js의 toCourse 참고
// slots[].day: 0=월 … 6=일 / 시간은 "HH:MM" 24시간제 문자열
export const DAYS = ['월', '화', '수', '목', '금', '토', '일'];

// 처음부터 시간표에 등록돼 있는 강의 id
export const INITIAL_REGISTERED_IDS = [];
