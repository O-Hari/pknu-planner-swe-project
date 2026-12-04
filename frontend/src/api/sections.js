import { apiFetch } from './client';

export const listTerms = () => apiFetch('/terms');
export const searchSections = (params) => apiFetch('/sections', { params });
export const getSection = (id) => apiFetch(`/sections/${id}`);
export const listSyllabi = (id) => apiFetch(`/sections/${id}/syllabi`);
export const getSyllabusDownload = (sectionId, syllabusId) =>
  apiFetch(`/sections/${sectionId}/syllabi/${syllabusId}/download`);

// 한 학기의 분반을 전부 불러온다. 백엔드는 한 번에 최대 100개라서 여러 번 나눠 요청한다.
// onProgress(지금까지 받은 분반들): 묶음 하나를 받을 때마다 호출돼서, 다 받기 전에도 화면에 보여줄 수 있다.
const PAGE = 100;
const PARALLEL = 8;

export async function fetchAllSections(termId, onProgress) {
  const all = [];
  let offset = 0;
  for (;;) {
    const offsets = Array.from({ length: PARALLEL }, (_, i) => offset + i * PAGE);
    const pages = await Promise.all(
      offsets.map((o) => searchSections({ term_id: termId, limit: PAGE, offset: o }))
    );
    for (const p of pages) all.push(...p);
    onProgress?.(all);
    if (pages.some((p) => p.length < PAGE)) return all;
    offset += PARALLEL * PAGE;
  }
}
