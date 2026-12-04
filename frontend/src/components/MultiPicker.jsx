import { useEffect, useRef, useState } from 'react';

// 여러 개 고르는 선택 상자: 누르면 칩 버튼 목록이 펼쳐진다. 바깥을 누르거나 Esc로 닫힌다.
// options: 고를 수 있는 값들(보여줄 순서대로), value: 고른 값들
// groups: options 대신 [{ label, options }]로 주면 제목을 달아 묶어서 2열로 보여준다
// optionLabel(v): 칩에 쓸 글자, summarize(고른 값들): 닫힌 상자에 쓸 글자
export default function MultiPicker({ title, options, groups, value, onChange, optionLabel = String, summarize }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !boxRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const sections = groups ?? [{ label: null, options }];
  const all = sections.flatMap((g) => g.options);
  // 고른 순서와 상관없이 목록 순서대로
  const picked = all.filter((v) => value.includes(v));
  const summary = picked.length === 0 ? '전체' : (summarize ?? ((p) => p.map(optionLabel).join(', ')))(picked);
  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <div className="picker" ref={boxRef}>
      <button
        type="button"
        className="input picker-button"
        aria-haspopup="true"
        aria-expanded={open}
        title={summary}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="picker-summary">{summary}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="picker-panel" role="group" aria-label={title}>
          <div className="picker-title">{title} <span className="sub">(여러 개 가능)</span></div>
          {all.length === 0 && <span className="sub">불러온 강의가 없어요</span>}
          {sections
            .filter((g) => g.options.length > 0)
            .map((g) => (
              <div key={g.label ?? ''} className="picker-group">
                {g.label && <div className="picker-group-label">{g.label}</div>}
                <div className={groups ? 'picker-grid' : 'picker-chips'}>
                  {g.options.map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={'chip' + (value.includes(v) ? ' chip-on' : '')}
                      aria-pressed={value.includes(v)}
                      title={optionLabel(v)}
                      onClick={() => toggle(v)}
                    >
                      {optionLabel(v)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          {picked.length > 0 && (
            <button type="button" className="btn btn-ghost btn-sm picker-clear" onClick={() => onChange([])}>
              선택 해제
            </button>
          )}
        </div>
      )}
    </div>
  );
}
