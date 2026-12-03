import { findConflict } from './time';

// groups: [[강의, 강의], [강의], ...]  각 그룹에서 정확히 1개씩 고른다
export function generateTimetables(
  groups,
  { freeDays = [], minCredit = 0, maxCredit = 99, limit = 200 } = {}
) {
  if (groups.length === 0) return [];
  const results = [];

  // 공강 요일에 수업이 있는 후보는 처음부터 제외
  const usable = groups.map((g) => g.filter((c) => !c.slots.some((s) => freeDays.includes(s.day))));
  if (usable.some((g) => g.length === 0)) return results;

  const pick = (i, chosen) => {
    if (results.length >= limit) return;
    if (i === usable.length) {
      const credit = chosen.reduce((sum, c) => sum + c.credit, 0);
      if (credit >= minCredit && credit <= maxCredit) results.push(chosen);
      return;
    }
    for (const course of usable[i]) {
      if (chosen.some((c) => c.id === course.id)) continue; // 두 그룹에 같은 강의가 있을 때
      if (findConflict(course, chosen)) continue;           // 시간 겹치면 건너뜀
      pick(i + 1, [...chosen, course]);
    }
  };
  pick(0, []);
  return results;
}