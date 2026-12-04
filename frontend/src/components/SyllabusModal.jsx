import { useEffect, useState } from 'react';
import { formatSlot } from '../utils/time';
import { listSyllabi, getSyllabusDownload } from '../api/sections';

const VARIANT_LABEL = { kor: '국문', eng: '영문' };
// 버튼 순서: 국문 → 영문 → 기타 (백엔드는 무작위 파일 ID 순으로 준다)
const VARIANT_ORDER = { kor: 0, eng: 1 };
const byVariant = (a, b) => (VARIANT_ORDER[a.variant] ?? 2) - (VARIANT_ORDER[b.variant] ?? 2);

export default function SyllabusModal({ course, onClose }) {
  const [state, setState] = useState({ loading: true, error: null, items: [] });
  const [opening, setOpening] = useState(null); // 다운로드 URL을 받는 중인 강의계획서 id
  const [pdf, setPdf] = useState(null); // 모달 안에서 보고 있는 PDF { id, url }
  const [pdfError, setPdfError] = useState(null);

  // ESC 키로 닫기
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // 이 분반의 강의계획서 목록 불러오기
  useEffect(() => {
    let cancelled = false;
    listSyllabi(course.id)
      .then((items) => !cancelled && setState({ loading: false, error: null, items: [...items].sort(byVariant) }))
      .catch((err) => !cancelled && setState({ loading: false, error: err.message, items: [] }));
    return () => {
      cancelled = true;
    };
  }, [course.id]);

  // PDF 보기: 백엔드가 5분짜리 서명 URL을 만들어 주면 모달 안 뷰어에 띄운다
  const openPdf = async (syllabus) => {
    if (pdf?.id === syllabus.id) return setPdf(null); // 같은 버튼을 다시 누르면 접기
    setOpening(syllabus.id);
    setPdfError(null);
    try {
      const { url } = await getSyllabusDownload(course.id, syllabus.id);
      setPdf({ id: syllabus.id, url });
    } catch (err) {
      setPdf(null);
      setPdfError(err.message);
    } finally {
      setOpening(null);
    }
  };
  const texts = state.items.filter((s) => s.content_text);

  return (
    <div className="overlay" onClick={onClose}>
      <div
        className={'dialog' + (pdf ? ' dialog-pdf' : '')}
        role="dialog"
        aria-modal="true"
        aria-label="강의계획서"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-head">
          <div>
            <div className="eyebrow">강의계획서</div>
            <h3 className="dialog-title">{course.title}</h3>
            <div className="sub">
              {course.professor || '교수 미정'} · {course.dept} · {course.credit}학점
              {course.type && ` · ${course.type}`}
            </div>
          </div>
          <button className="icon-btn" aria-label="닫기" onClick={onClose}>
            ×
          </button>
        </div>

        <dl className="info">
          <dt>교과목</dt>
          <dd>
            {course.courseNo} · {course.section}분반
          </dd>
          <dt>강의 시간</dt>
          <dd>
            {course.slots.length ? course.slots.map(formatSlot).join(' · ') : '시간 미정'}
            {course.room && ` · ${course.room}`}
          </dd>

          <dt>계획서</dt>
          <dd>
            {state.loading && <span className="muted">불러오는 중…</span>}
            {state.error && <span className="conflict">불러오지 못했어요: {state.error}</span>}
            {!state.loading && !state.error && state.items.length === 0 && (
              <span className="muted">등록된 강의계획서가 없어요</span>
            )}
            <div className="btn-row" style={{ flexWrap: 'wrap' }}>
              {state.items
                .filter((s) => s.download_available)
                .map((s) => (
                  <button
                    key={s.id}
                    className={'btn btn-sm ' + (pdf?.id === s.id ? 'btn-primary' : 'btn-outline')}
                    disabled={opening === s.id}
                    aria-pressed={pdf?.id === s.id}
                    onClick={() => openPdf(s)}
                  >
                    {opening === s.id ? '여는 중…' : `${VARIANT_LABEL[s.variant] ?? ''} PDF 보기`.trim()}
                  </button>
                ))}
            </div>
          </dd>

          {texts.map((s) => (
            <div key={s.id} style={{ display: 'contents' }}>
              <dt>내용</dt>
              <dd style={{ whiteSpace: 'pre-wrap', maxHeight: '18.75rem', overflow: 'auto' }}>{s.content_text}</dd>
            </div>
          ))}
        </dl>

        {pdfError && <div className="conflict">PDF를 열지 못했어요: {pdfError}</div>}
        {pdf && (
          <div className="pdf-viewer">
            <iframe key={pdf.url} src={pdf.url} title={`${course.title} 강의계획서`} />
            <div className="pdf-actions">
              <span className="sub">링크는 5분 동안 유효해요</span>
              <a className="btn btn-ghost btn-sm" href={pdf.url} target="_blank" rel="noreferrer">
                새 탭에서 열기
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
