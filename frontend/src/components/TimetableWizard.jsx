import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DAYS } from '../data/courses';
import { formatSlot } from '../utils/time';
import { generateTimetables } from '../utils/wizard';
import Timetable from './Timetable';

// 강의명 가나다순, 같은 이름이면 원래 순서(분반 순) 유지 — sort는 안정 정렬
const collator = new Intl.Collator('ko'); // 3천 개 넘게 정렬하므로 localeCompare보다 빠른 Collator 재사용
const byTitle = (a, b) => collator.compare(a.title, b.title);

export default function TimetableWizard({ courses, onApply, onClose, applying, applyError }) {
  const [step, setStep] = useState(1); // 1 강의 그룹 → 2 조건 → 3 결과
  const [query, setQuery] = useState('');
  const [checked, setChecked] = useState([]); // 체크한 강의 id
  const [groups, setGroups] = useState([]);   // [[강의, ...], ...]
  const [freeDays, setFreeDays] = useState([]);
  // 입력칸 글자 그대로 저장 (지우고 새로 입력할 수 있게). 숫자로는 시간표 만들 때 바꾼다.
  const [minCredit, setMinCredit] = useState('0');
  const [maxCredit, setMaxCredit] = useState('21');
  const [results, setResults] = useState([]);
  const [index, setIndex] = useState(0);
  const [editingIndex, setEditingIndex] = useState(null); // 수정 중인 그룹 번호 (없으면 null)
  // 수정 중인 그룹의 강의 id: 체크를 풀어도 목록 맨 위에 그대로 남겨 다시 고르기 쉽게 한다
  const [pinnedIds, setPinnedIds] = useState([]);
  const pickListRef = useRef(null);
  const groupListRef = useRef(null);

  // 필수 그룹(강의 1개짜리)에 들어간 강의명 → 그룹 번호. 같은 이름의 다른 분반까지 다른 그룹에서 고를 수 없다.
  // 지금 수정 중인 그룹은 제외해서, 그 그룹을 고칠 때는 다시 고를 수 있게 한다.
  const requiredGroupOf = useMemo(() => new Map(
    groups.flatMap((g, i) => (g.length === 1 && i !== editingIndex ? [[g[0].title, i]] : [])),
  ), [groups, editingIndex]);

  // 반대 순서도 막는다: 강의 1개만 체크(=필수)했는데 같은 이름이 이미 다른 그룹에 있으면 추가 불가
  const requiredConflict = useMemo(() => {
    if (checked.length !== 1) return null;
    const course = courses.find((c) => c.id === checked[0]);
    if (!course) return null;
    const group = groups.findIndex((g, i) => i !== editingIndex && g.some((c) => c.title === course.title));
    return group === -1 ? null : { title: course.title, group };
  }, [checked, courses, groups, editingIndex]);

  // 입력칸은 바로 바뀌고, 3천 개 넘는 강의 필터링·정렬은 한 박자 늦게 해서 타이핑이 끊기지 않게 한다
  const q = useDeferredValue(query.trim());
  const sorted = useMemo(() => [...courses].sort(byTitle), [courses]); // 강의명 정렬은 한 번만
  const list = useMemo(() => {
    const pinned = courses.filter((c) => pinnedIds.includes(c.id));
    const others = sorted
      .filter((c) => !pinnedIds.includes(c.id))
      .filter((c) => checked.includes(c.id) || c.title.includes(q) || c.professor.includes(q))
      .slice(0, q ? 200 : 50); // 3천 개 넘는 강의를 한 번에 그리지 않도록 제한
    return [...pinned, ...others];
  }, [courses, sorted, pinnedIds, checked, q]);

  const toggleFreeDay = (d) =>
    setFreeDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));

  const toggleChecked = (id) =>
    setChecked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  // 새 그룹 추가, 수정 중이면 그 그룹을 덮어씀
const addGroup = () => {
  const picked = courses.filter((c) => checked.includes(c.id));
  setGroups((g) =>
    editingIndex === null ? [...g, picked] : g.map((x, i) => (i === editingIndex ? picked : x))
  );
  setChecked([]);
  setEditingIndex(null);
  setPinnedIds([]);
};

// 수정 시작: 그룹의 강의를 체크 목록에 다시 체크해 둔다
const editGroup = (i) => {
  const ids = groups[i].map((c) => c.id);
  setChecked(ids);
  setPinnedIds(ids); // 그룹 강의를 목록 맨 위로
  setQuery(''); // 검색어 때문에 체크된 강의가 안 보이는 일 방지
  setEditingIndex(i);
  if (pickListRef.current) pickListRef.current.scrollTop = 0;
};

const cancelEdit = () => {
  setChecked([]);
  setEditingIndex(null);
  setPinnedIds([]);
};

const removeGroup = (i) => {
  setGroups((g) => g.filter((_, idx) => idx !== i));
  cancelEdit(); // 번호가 밀리니까 수정 상태는 해제
};

  const generate = () => {
    setResults(generateTimetables(groups, {
      freeDays,
      minCredit: minCredit === '' ? 0 : Number(minCredit),   // 비우면 최소 제한 없음
      maxCredit: maxCredit === '' ? 99 : Number(maxCredit),  // 비우면 최대 제한 없음
    }));
    setIndex(0);
    setStep(3);
  };

  // 강의 목록·그룹 목록 최소 높이 = 앞의 3개 항목 실제 높이 (줄바꿈된 항목도 3개가 다 보이게)
  useLayoutEffect(() => {
    for (const list of [pickListRef.current, groupListRef.current]) {
      if (!list) continue;
      const items = [...list.children].slice(0, 3);
      // 강의 목록은 검색 결과가 3개 미만이면 마지막 높이를 유지 (검색할 때 창이 출렁이지 않게)
      if (list === pickListRef.current && items.length < 3) continue;
      if (items.length === 0) { list.style.removeProperty('--list-min'); continue; }
      const style = getComputedStyle(list);
      const extra = list.offsetHeight - list.clientHeight            // 테두리
        + (parseFloat(style.rowGap) || 0) * (items.length - 1);      // 항목 사이 간격
      const height = items.reduce((sum, el) => sum + el.offsetHeight, 0) + extra;
      list.style.setProperty('--list-min', `${height}px`);
    }
  });

  const current = results[index];
  const credit = current ? current.reduce((s, c) => s + c.credit, 0) : 0;

  return (
    <div className="overlay" onClick={onClose}>
      <div
        className="dialog wizard"
        role="dialog"
        aria-modal="true"
        aria-label="시간표 마법사"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-head">
          <div>
            <div className="eyebrow">시간표 마법사 · {step}/3</div>
            <h3 className="dialog-title">{['강의 그룹 만들기', '조건 정하기', '시간표 고르기'][step - 1]}</h3>
          </div>
          <button className="icon-btn" aria-label="닫기" onClick={onClose}>×</button>
        </div>

        {step === 1 && (
          <>
            <p className="sub">
              한 과목만 체크해서 추가하면 <b>꼭 들을 강의</b>, 여러 과목을 체크하면 <b>그중 하나</b>를 골라 시간표를 만들어요.
            </p>
            <input
              className="input"
              placeholder="강의 제목 또는 교수명"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <ul className="pick-list" ref={pickListRef}>
              {list.map((c) => {
                const isChecked = checked.includes(c.id);
                const requiredIn = requiredGroupOf.get(c.title);
                const locked = requiredIn !== undefined && !isChecked; // 체크된 건 풀 수는 있게
                const className = [pinnedIds.includes(c.id) && 'pick-pinned', locked && 'pick-locked']
                  .filter(Boolean).join(' ') || undefined;
                return (
                  <li key={c.id} className={className}>
                    <label className="pick-item">
                      <input type="checkbox" checked={isChecked} disabled={locked}
                        onChange={() => toggleChecked(c.id)} />
                      <span className="pick-title">{c.title}</span>
                      <span className="sub">
                        {c.professor} · {c.credit}학점 · {c.slots.map(formatSlot).join(' / ')}
                      </span>
                      {requiredIn !== undefined && <span className="pick-tag">필수 · 그룹 {requiredIn + 1}</span>}
                    </label>
                  </li>
                );
              })}
              {list.length === 0 && <li className="pick-empty">검색 결과가 없어요</li>}
            </ul>
            <div className="btn-row">
  <button className="btn btn-outline" disabled={checked.length === 0 || requiredConflict !== null} onClick={addGroup}>
    {editingIndex === null
      ? `선택한 ${checked.length}개를 그룹으로 추가`
      : `그룹 ${editingIndex + 1} 수정 완료 (${checked.length}개)`}
  </button>
  {editingIndex !== null && (
    <button className="btn btn-ghost" onClick={cancelEdit}>수정 취소</button>
  )}
</div>
            {requiredConflict && (
              <p className="form-error" role="alert">
                {requiredConflict.title}은(는) 이미 그룹 {requiredConflict.group + 1}에 있어서 필수로 추가할 수 없어요.
                그룹 {requiredConflict.group + 1}에서 빼거나 그 그룹을 삭제한 뒤 추가해 주세요.
              </p>
            )}

            <div className="group-list" ref={groupListRef}>
              {groups.map((g, i) => (
                <div key={i} className={'group-item' + (editingIndex === i ? ' group-editing' : '')}>
  <span>
    <b>그룹 {i + 1}</b> {g.map((c) => c.title).join(' / ')}
    {g.length === 1 ? ' (필수)' : ' 중 1개'}
  </span>
  <div className="btn-row">
    <button className="btn btn-ghost btn-sm" onClick={() => editGroup(i)}>수정</button>
    <button className="btn btn-ghost btn-sm" onClick={() => removeGroup(i)}>삭제</button>
  </div>
</div>
              ))}
            </div>
            <div className="dialog-actions">
              <button className="btn btn-primary" disabled={groups.length === 0} onClick={() => setStep(2)}>
                다음
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="field">
              <span className="field-label">공강으로 만들 요일</span>
              <div className="chips">
                {DAYS.map((d, i) => (
                  <button
                    key={d}
                    className={'chip' + (freeDays.includes(i) ? ' chip-on' : '')}
                    aria-pressed={freeDays.includes(i)}
                    onClick={() => toggleFreeDay(i)}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <div className="form-row">
              <label className="field">
                <span className="field-label">최소 학점</span>
                <input className="input" type="number" min="0" value={minCredit}
                  onChange={(e) => setMinCredit(e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">최대 학점</span>
                <input className="input" type="number" min="0" value={maxCredit}
                  onChange={(e) => setMaxCredit(e.target.value)} />
              </label>
            </div>
            <div className="dialog-actions">
              <button className="btn btn-ghost" onClick={() => setStep(1)}>이전</button>
              <button className="btn btn-primary" onClick={generate}>시간표 만들기</button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            {results.length === 0 ? (
              <p className="sub">
                조건에 맞는 시간표가 없어요. 공강 요일이나 학점 범위를 바꾸거나, 서로 겹치는 강의를 그룹에서 빼 보세요.
              </p>
            ) : (
              <>
                <div className="wiz-nav">
                  <button className="icon-btn" aria-label="이전 시간표" disabled={index === 0}
                    onClick={() => setIndex(index - 1)}>‹</button>
                  <strong>{index + 1} / {results.length}</strong>
                  <button className="icon-btn" aria-label="다음 시간표" disabled={index === results.length - 1}
                    onClick={() => setIndex(index + 1)}>›</button>
                  <span className="sub">{current.length}과목 · {credit}학점</span>
                </div>
                <Timetable courses={current} preview={null} readOnly />
              </>
            )}
            {applyError && <p className="form-error" role="alert">{applyError}</p>}
            <div className="dialog-actions">
              <button className="btn btn-ghost" disabled={applying} onClick={() => setStep(2)}>조건 바꾸기</button>
              {current && (
                <button className="btn btn-primary" disabled={applying} onClick={() => onApply(current.map((c) => c.id))}>
                  {applying ? '저장 중…' : '이 시간표 적용'}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
