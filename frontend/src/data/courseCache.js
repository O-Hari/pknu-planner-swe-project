// 한 번 받은 강의 목록을 브라우저(localStorage)에 저장해 두고, 다음 방문 때 바로 보여준다.
// 저장 형식이나 toCourse 변환 규칙을 바꾸면 VERSION을 올려서 옛 저장본을 버리게 한다.
const KEY = 'timetable:courses';
const VERSION = 2;

export function loadCachedCourses() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.version !== VERSION || !Array.isArray(saved.courses)) return null;
    return saved; // { version, term, courses, savedAt }
  } catch {
    return null; // 저장소를 못 쓰거나 내용이 깨진 경우 → 그냥 새로 받는다
  }
}

export function saveCachedCourses(term, courses) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, term, courses, savedAt: Date.now() }));
  } catch {
    // 용량 초과·시크릿 모드 등: 저장 못 해도 앱은 그대로 동작
  }
}
