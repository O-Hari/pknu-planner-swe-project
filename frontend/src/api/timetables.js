import { apiFetch } from './client';

// 로그인한 사용자의 시간표 API. 모두 로그인 토큰이 필요하다.
const auth = { auth: true };

export const listTimetables = (termId) =>
  apiFetch('/timetables', { ...auth, params: { term_id: termId } });

export const createTimetable = (termId, title = '내 시간표') =>
  apiFetch('/timetables', {
    ...auth,
    method: 'POST',
    body: JSON.stringify({ term_id: termId, title, is_primary: true }),
  });

export const getTimetable = (id) => apiFetch(`/timetables/${id}`, auth);

export const addSection = (timetableId, sectionId) =>
  apiFetch(`/timetables/${timetableId}/sections/${sectionId}`, { ...auth, method: 'PUT' });

export const removeSection = (timetableId, sectionId) =>
  apiFetch(`/timetables/${timetableId}/sections/${sectionId}`, { ...auth, method: 'DELETE' });

// 이 학기의 내 시간표를 찾고, 없으면 새로 만든다. 맨 앞(대표 시간표 → 최신 순)을 쓴다.
export async function loadOrCreateTimetable(termId) {
  const list = await listTimetables(termId);
  const id = list[0]?.id ?? (await createTimetable(termId)).id;
  return getTimetable(id);
}
