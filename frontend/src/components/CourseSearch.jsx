import { useMemo, useState } from 'react';
import { DAYS } from '../data/courses';
import { findConflict, formatSlot, toMin } from '../utils/time';
import MultiPicker from './MultiPicker';

const MAX_SHOWN = 100; // 결과가 너무 많으면 화면이 느려져서 앞부분만 보여준다

// 시간 필터에서 고를 수 있는 시각 (08:00 ~ 22:00, 1시간 단위)
const HOURS = Array.from({ length: 15 }, (_, i) => 8 + i);
const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;

// 학점 필터: 0 · 1 · 2 · 3학점은 정확히 일치, 마지막은 4학점 이상. 여러 개 고를 수 있다.
const CREDIT_4_PLUS = '4+';
const CREDITS = ['0', '1', '2', '3', CREDIT_4_PLUS];
const creditLabel = (v) => (v === CREDIT_4_PLUS ? '4학점 이상' : `${v}학점`);

// 닫힌 상자 글자: "1, 3학점" / "2학점, 4학점 이상" 처럼 단위는 한 번만
function summarizeCredits(picked) {
  const nums = picked.filter((v) => v !== CREDIT_4_PLUS);
  return [nums.length ? `${nums.join(', ')}학점` : '', picked.includes(CREDIT_4_PLUS) ? '4학점 이상' : '']
    .filter(Boolean)
    .join(', ');
}

// 수업이 모두 [from, to] 시간 안에 들어가는지. 시간 미정 강의는 제외한다.
function withinHours(course, from, to) {
  if (from === '' && to === '') return true;
  if (course.slots.length === 0) return false;
  const lo = from === '' ? -Infinity : Number(from) * 60;
  const hi = to === '' ? Infinity : Number(to) * 60;
  return course.slots.every((s) => toMin(s.start) >= lo && toMin(s.end) <= hi);
}

// 고른 학점 중 하나라도 맞으면 통과. 아무것도 안 골랐으면 전체.
function matchCredit(course, credits) {
  if (credits.length === 0) return true;
  return credits.some((v) => (v === CREDIT_4_PLUS ? course.credit >= 4 : course.credit === Number(v)));
}

export default function CourseSearch({
  courses, loadState, registered, canEdit, onAdd, onOpenSyllabus, onPreview, hidden, onClose,
}) {
  const [query, setQuery] = useState('');
  const [days, setDays] = useState([]); // 선택한 요일 (0=월 … 6=일)
  const [dept, setDept] = useState('');
  const [types, setTypes] = useState([]); // 고른 구분들 (전공선택, 전공필수, 균형교양 …)
  const [fromHour, setFromHour] = useState('');
  const [toHour, setToHour] = useState('');
  const [credits, setCredits] = useState([]); // 고른 학점들
  const [advancedOpen, setAdvancedOpen] = useState(false); // 상세 필터(주말·구분·수업 시간·학점) 펼침
  // 구분 목록: 불러온 강의에 실제로 있는 값을 많은 순으로
  const typeOptions = useMemo(() => {
    const count = new Map();
    for (const c of courses) if (c.type) count.set(c.type, (count.get(c.type) ?? 0) + 1);
    return [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || a.localeCompare(b, 'ko'));
  }, [courses]);
  // 이름에 '전공' / '교양'이 들어가는지로 묶는다. 나머지는 기타.
  const typeGroups = useMemo(() => {
    const groups = [
      { label: '전공', options: [] },
      { label: '교양', options: [] },
      { label: '기타', options: [] },
    ];
    for (const t of typeOptions) {
      groups[t.includes('전공') ? 0 : t.includes('교양') ? 1 : 2].options.push(t);
    }
    return groups;
  }, [typeOptions]);

  const filtered = Boolean(query || days.length || dept || types.length || fromHour || toHour || credits.length);
  const resetFilters = () => {
    setQuery('');
    setDays([]);
    setDept('');
    setTypes([]);
    setFromHour('');
    setToHour('');
    setCredits([]);
  };

  const registeredIds = new Set(registered.map((c) => c.id));

  // 검색: 강의명 / 교수명 / 과목코드, 필터: 요일 / 학과 / 구분 / 시간 / 학점
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return courses.filter(
      (c) =>
        (!q ||
          c.title.toLowerCase().includes(q) ||
          c.professor.toLowerCase().includes(q) ||
          c.courseNo.toLowerCase().includes(q)) &&
        (days.length === 0 || c.slots.some((s) => days.includes(s.day))) &&
        (!dept.trim() || c.dept.includes(dept.trim())) &&
        (types.length === 0 || types.includes(c.type)) &&
        withinHours(c, fromHour, toHour) &&
        matchCredit(c, credits)
    );
  }, [courses, query, days, dept, types, fromHour, toHour, credits]);

  const toggleDay = (d) =>
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));

  // 상세 필터 펼치기/접기 글자 버튼
  const advancedToggle = (
    <button
      type="button"
      className="search-advanced"
      aria-expanded={advancedOpen}
      onClick={() => setAdvancedOpen(!advancedOpen)}
    >
      {advancedOpen ? '상세 필터 접기' : '상세 필터'}
    </button>
  );

  return (
    <section className="card card-side card-search" hidden={hidden}>
      <div className="card-head">
        <h2 className="card-title search-heading">
          <img src="/uniplan/search.svg" alt="" width="30" height="30" />
          강의 검색
        </h2>
        <div className="btn-row">
          {filtered && (
            <button className="btn btn-ghost btn-sm" onClick={resetFilters}>초기화</button>
          )}
          <button className="icon-btn search-close" aria-label="강의 검색 닫기" onClick={onClose}>
            ×
          </button>
        </div>
      </div>

      <label className="field">
        <span className="field-label">강의명 · 교수명 · 과목코드</span>
        <input
          className="input"
          type="text"
          placeholder="과목명이나 교수님 이름을 입력하세요"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      <div className="field">
        <span className="field-label">요일</span>
        <div className="chips">
          {DAYS.map((d, i) => (
            <button
              key={d}
              // 접혀 있을 때는 월~금만 (이미 고른 주말은 계속 보여줌)
              hidden={i > 4 && !advancedOpen && !days.includes(i)}
              className={'chip' + (days.includes(i) ? ' chip-on' : '')}
              aria-pressed={days.includes(i)}
              onClick={() => toggleDay(i)}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      <div className="form-row">
        <div className="field">
          {/* 학과 라벨 오른쪽에 글자형 '상세 필터' 토글 */}
          <div className="search-filter-label">
            <label className="field-label" htmlFor="course-dept">학과</label>
            {!advancedOpen && advancedToggle}
          </div>
          <input
            id="course-dept"
            className="input"
            type="text"
            placeholder="학과 또는 전공명"
            value={dept}
            onChange={(e) => setDept(e.target.value)}
          />
        </div>
        {advancedOpen && (
        <div className="field">
          {/* 펼쳤을 때는 줄 맨 오른쪽(구분 라벨 옆)에 '접기' */}
          <div className="search-filter-label">
            <span className="field-label">구분</span>
            {advancedToggle}
          </div>
          <MultiPicker title="구분 선택" groups={typeGroups} value={types} onChange={setTypes} />
        </div>
        )}
      </div>

      {advancedOpen && (
      <div className="form-row">
        <div className="field field-time">
          <span className="field-label" title="고른 시간 안에 수업이 모두 들어가는 강의만 보여요">수업 시간</span>
          <div className="time-range">
            <select className="input" aria-label="시작 시각" value={fromHour}
              onChange={(e) => setFromHour(e.target.value)}>
              <option value="">미정</option>
              {HOURS.filter((h) => toHour === '' || h < Number(toHour)).map((h) => (
                <option key={h} value={h}>{hourLabel(h)}</option>
              ))}
            </select>
            <span className="sub">~</span>
            <select className="input" aria-label="끝 시각" value={toHour}
              onChange={(e) => setToHour(e.target.value)}>
              <option value="">미정</option>
              {HOURS.filter((h) => fromHour === '' || h > Number(fromHour)).map((h) => (
                <option key={h} value={h}>{hourLabel(h)}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="field field-credit">
          <span className="field-label">학점</span>
          <MultiPicker
            title="학점 선택"
            options={CREDITS}
            value={credits}
            onChange={setCredits}
            optionLabel={creditLabel}
            summarize={summarizeCredits}
          />
        </div>
      </div>
      )}

      <div className="result-head">
        <strong>
          {courses.length === 0 && loadState.loading
            ? '강의 목록 불러오는 중…'
            : `검색 결과 ${results.length}개`}
        </strong>
        <span className="sub">
          {loadState.loading && !loadState.fromCache && courses.length > 0
            ? `불러오는 중… ${loadState.loaded}개 받음`
            : '시간이 겹치면 등록할 수 없어요'}
        </span>
      </div>

      <ul className="result-list">
        {loadState.error && (
          <li className="conflict">
            {courses.length > 0
              ? `최신 강의 목록을 받지 못해 저장된 목록을 보여주고 있어요: ${loadState.error}`
              : `강의 목록을 불러오지 못했어요: ${loadState.error} (백엔드 서버가 켜져 있는지 확인하세요)`}
          </li>
        )}
        {results.slice(0, MAX_SHOWN).map((c) => {
          const isRegistered = registeredIds.has(c.id);
          const conflict = isRegistered ? null : findConflict(c, registered);
          const canAdd = !isRegistered && !conflict;
          return (
            <li
              key={c.id}
              className="result"
              onMouseEnter={() => onPreview(canAdd ? c : null)}
              onMouseLeave={() => onPreview(null)}
              onFocus={() => onPreview(canAdd ? c : null)}
              onBlur={() => onPreview(null)}
            >
              <div className="result-top">
                <div>
                  <div className="result-title">{c.title}</div>
                  <div className="sub">
                    {c.professor || '교수 미정'} · {c.dept} · {c.credit}학점 · {c.courseNo}-{c.section}
                  </div>
                </div>
                <span className="slot-tag">
                  {c.slots.length ? c.slots.map(formatSlot).join(' / ') : '시간 미정'}
                </span>
              </div>

              <div className="result-actions">
                {conflict && (
                  <span className="conflict">
                    {conflict.course.title}({DAYS[conflict.slot.day]} {conflict.slot.start})와 겹쳐요
                  </span>
                )}
                <button className="btn btn-ghost btn-sm" onClick={() => onOpenSyllabus(c)}>
                  강의계획서
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  disabled={!canAdd || !canEdit}
                  onClick={() => onAdd(c)}
                >
                  {isRegistered ? '등록됨' : conflict ? '등록 불가' : '등록'}
                </button>
              </div>
            </li>
          );
        })}
        {results.length > MAX_SHOWN && (
          <li className="sub">
            앞 {MAX_SHOWN}개만 표시했어요. 검색어나 필터로 범위를 좁혀 보세요.
          </li>
        )}
        {!loadState.loading && !loadState.error && results.length === 0 && (
          <li className="sub">검색 결과가 없어요</li>
        )}
      </ul>
    </section>
  );
}
