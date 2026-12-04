
import { DAYS } from '../data/courses';

// 기본 시간표 범위
export const START_HOUR = 9;
export const END_HOUR = 18;

// 한 시간당 60px
export const PIXELS_PER_HOUR = 60;

// HH:MM -> 분 단위 변환
export const toMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

// 강의 시간표 범위 계산
export function getTimetableRange(courses) {
  const slots = courses.flatMap(course => course.slots || []);

  let startHour = START_HOUR;
  let endHour = END_HOUR;
  let endDay = 4;

  slots.forEach(slot => {
    const start = toMin(slot.start);
    const end = toMin(slot.end);

    startHour = Math.min(startHour, Math.floor(start / 60));
    endHour = Math.max(endHour, Math.ceil(end / 60));
    endDay = Math.max(endDay, slot.day);
  });

  return {
    startHour,
    endHour,
    days: DAYS.slice(0, endDay + 1),
  };
}

// 강의 블록 위치 계산
export function blockPosition(start, end, startHour, endHour) {
  const total = (endHour - startHour) * 60;

  const s = toMin(start);
  const e = toMin(end);

  if (e <= startHour * 60 || s >= endHour * 60) {
    return null;
  }

  return {
    top: `${((s - startHour * 60) / total) * 100}%`,
    height: `${((e - s) / total) * 100}%`,
  };
}

// 강의 시간 표시
export const formatSlot = (slot) =>
  `${DAYS[slot.day]} ${slot.start}–${slot.end}`;

// 강의 시간 충돌 검사
const slotsOverlap = (a, b) =>
  a.day === b.day &&
  toMin(a.start) < toMin(b.end) &&
  toMin(b.start) < toMin(a.end);

export function findConflict(course, registered) {
  for (const other of registered) {
    if (other.id === course.id) continue;

    for (const slot of other.slots) {
      if (course.slots.some(s => slotsOverlap(s, slot))) {
        return { course: other, slot };
      }
    }
  }

  return null;
}

// ── 백엔드 응답(분반) → 화면용 강의 객체 ─────────────────────
// 교시 → 시각 규칙: n교시 = (8+n)시 00분 ~ 50분  (1교시 09:00–09:50, 9교시 17:00–17:50)
// 학교 규칙이 다르면 이 두 상수만 고치면 된다.
const FIRST_PERIOD_HOUR = 8; // 0교시가 시작하는 시각
const PERIOD_MINUTES = 50;

const pad = (n) => String(n).padStart(2, '0');
const fromMin = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const periodStart = (p) => (FIRST_PERIOD_HOUR + p) * 60;

function meetingsToSlots(meetings) {
  const slots = [];

  // 실제 시각이 있는 수업
  for (const m of meetings) {
    if (m.starts_at && m.ends_at) {
      slots.push({ day: m.weekday - 1, start: m.starts_at.slice(0, 5), end: m.ends_at.slice(0, 5), room: m.room });
    }
  }

  // 교시로만 있는 수업: 같은 요일의 연속된 교시를 하나의 블록으로 합친다 (7·8교시 → 15:00–16:50)
  const byDay = new Map();
  for (const m of meetings) {
    if (m.period == null || m.starts_at) continue;
    if (!byDay.has(m.weekday)) byDay.set(m.weekday, []);
    byDay.get(m.weekday).push(m);
  }
  for (const [weekday, list] of byDay) {
    list.sort((a, b) => a.period - b.period);
    let run = [list[0]];
    const flush = () => {
      const first = run[0].period;
      const last = run[run.length - 1].period;
      slots.push({
        day: weekday - 1,
        start: fromMin(periodStart(first)),
        end: fromMin(periodStart(last) + PERIOD_MINUTES),
        periods: run.map((m) => m.period),
        room: run[0].room,
      });
    };
    for (const m of list.slice(1)) {
      if (m.period === run[run.length - 1].period + 1) run.push(m);
      else { flush(); run = [m]; }
    }
    flush();
  }

  return slots.sort((a, b) => a.day - b.day || toMin(a.start) - toMin(b.start));
}

export function toCourse(section) {
  const c = section.course ?? {};
  return {
    id: section.id,
    title: c.course_name ?? '',
    professor: section.instructor_name ?? '',
    dept: c.department ?? '',
    credit: Number(c.credits ?? 0),
    type: c.course_type ?? '',
    courseNo: c.course_code ?? '',
    section: section.section_code,
    room: section.room_summary ?? '',
    slots: meetingsToSlots(section.meetings ?? []),
  };
}
