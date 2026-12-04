import { useMemo, useState, useEffect, useRef } from 'react';
import { listTerms, fetchAllSections } from './api/sections';
import { loadOrCreateTimetable, getTimetable, addSection, removeSection } from './api/timetables';
import { useAuth, signOut } from './useAuth';
import { supabase } from './supabase';
import { INITIAL_REGISTERED_IDS } from './data/courses';
import { loadCachedCourses, saveCachedCourses } from './data/courseCache';
import { findConflict, toCourse } from './utils/time';
import Timetable from './components/Timetable';
import CourseSearch from './components/CourseSearch';
import SyllabusModal from './components/SyllabusModal';
import TimetableWizard from './components/TimetableWizard';
import LoginModal from './components/LoginModal';
import Calendar from './components/Calendar';
import SyllabusCatalog from './components/SyllabusCatalog';

const PAGES = [
  { id: 'timetable', label: '시간표', icon: 'calendar' },
  { id: 'tasks', label: '할 일' },
  { id: 'calendar', label: '캘린더' },
  { id: 'syllabus', label: '강의계획서' },
];

const sectionIds = (timetable) => timetable.sections.map((section) => section.course_section_id);

export default function App() {
  const [activePage, setActivePage] = useState('timetable');
  const [registeredIds, setRegisteredIds] = useState(INITIAL_REGISTERED_IDS);
  const [preview, setPreview] = useState(null); // 검색 결과에 올려둔 강의(등록 전 미리보기)
  const [syllabus, setSyllabus] = useState(null); // 강의계획서를 보고 있는 강의
  const [wizardOpen, setWizardOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(true);
  const user = useAuth(); // undefined: 확인 중 / null: 로그아웃 / 객체: 로그인

  // 지난번에 저장해 둔 목록이 있으면 일단 그걸로 바로 시작한다
  const [cached] = useState(loadCachedCourses);
  const [term, setTerm] = useState(cached?.term ?? null);
  const [courses, setCourses] = useState(cached?.courses ?? []);
  // loading: 아직 받는 중 / loaded: 지금까지 받은 개수 / error: 실패 메시지
  const [loadState, setLoadState] = useState({ loading: true, loaded: 0, error: null });

  // 가장 최근 학기의 강의 목록을 백엔드에서 불러온다.
  // 저장본이 없으면 받는 대로 화면에 채우고, 저장본이 있으면 다 받은 뒤 한 번에 바꾼다.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const terms = await listTerms(); // 최신 학기가 맨 앞
        if (!terms.length) throw new Error('등록된 학기가 없습니다.');
        const latest = terms[0];
        const useCache = cached?.term?.id === latest.id; // 학기가 바뀌었으면 저장본은 버린다
        if (cancelled) return;
        setTerm(latest);
        if (!useCache) setCourses([]);

        const sections = await fetchAllSections(latest.id, (soFar) => {
          if (cancelled) return;
          setLoadState({ loading: true, loaded: soFar.length, error: null });
          if (!useCache) setCourses(soFar.map(toCourse));
        });
        if (cancelled) return;
        const fresh = sections.map(toCourse);
        setCourses(fresh);
        setLoadState({ loading: false, loaded: fresh.length, error: null });
        saveCachedCourses(latest, fresh);
      } catch (err) {
        if (!cancelled) setLoadState((s) => ({ ...s, loading: false, error: err.message }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cached]);

  // ── 로그인 시 서버 시간표와 연결 ─────────────────────────
  // saved: 어느 사용자·학기의 시간표인지(key)와 그 id. key가 지금과 다르면 아직 연결 전이다.
  const [saved, setSaved] = useState({ key: null, id: null });
  const [saveState, setSaveState] = useState({ status: 'idle', message: null });
  const [syncAttempt, setSyncAttempt] = useState(0);
  const [timetableRevision, setTimetableRevision] = useState(0);
  const syncKey = user && term ? `${user.id}:${term.id}` : null;
  const timetableId = saved.key === syncKey ? saved.id : null;
  const saving = useRef(false);
  const canEditTimetable = user === null || Boolean(timetableId && saveState.status !== 'saving');

  const idsRef = useRef(registeredIds);
  useEffect(() => {
    idsRef.current = registeredIds;
  }, [registeredIds]);

  // 로그인하면 이 학기 내 시간표를 불러온다(없으면 만든다).
  // 서버 시간표가 비어 있고 로그인 전에 담아 둔 강의가 있으면 그걸 올린다.
  useEffect(() => {
    if (!syncKey) return;
    let cancelled = false;
    (async () => {
      setSaveState({ status: 'loading', message: null });
      try {
        const detail = await loadOrCreateTimetable(term.id);
        const serverIds = sectionIds(detail);
        const localIds = idsRef.current;
        if (serverIds.length === 0 && localIds.length > 0) {
          for (const id of localIds) {
            if (cancelled) return;
            await addSection(detail.id, id);
          }
        } else if (!cancelled) {
          setRegisteredIds(serverIds);
        }
        if (cancelled) return;
        setSaved({ key: syncKey, id: detail.id, title: detail.title });
        setSaveState({ status: 'saved', message: null });
      } catch (err) {
        if (!cancelled) setSaveState({ status: 'error', message: `시간표 불러오기 실패: ${err.message}` });
      }
    })();
    return () => {
      cancelled = true;
    };
    // term.id는 syncKey에 들어 있다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncKey, syncAttempt]);

  const changeRegistered = async (next) => {
    if (!canEditTimetable || saving.current) return false;
    if (!user) {
      setRegisteredIds(next);
      return true;
    }
    saving.current = true;
    setSaveState({ status: 'saving', message: null });
    try {
      const previous = saveState.status === 'error'
        ? sectionIds(await getTimetable(timetableId))
        : registeredIds;
      // 기존 분반이 남아 있으면 새 분반이 같은 시간대에 등록될 수 없다.
      for (const id of previous.filter((id) => !next.includes(id))) {
        await removeSection(timetableId, id);
      }
      for (const id of next.filter((id) => !previous.includes(id))) {
        await addSection(timetableId, id);
      }
      setRegisteredIds(next);
      setSaveState({ status: 'saved', message: null });
      return true;
    } catch (err) {
      const actual = await getTimetable(timetableId).catch(() => null);
      if (actual) setRegisteredIds(sectionIds(actual));
      setSaveState({ status: 'error', message: `시간표 저장 실패: ${err.message}` });
      return false;
    } finally {
      saving.current = false;
      setTimetableRevision((revision) => revision + 1);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    setSaved({ key: null, id: null });
    setRegisteredIds(INITIAL_REGISTERED_IDS);
    setSaveState({ status: 'idle', message: null });
  };

  const registered = useMemo(
    () => courses.filter((c) => registeredIds.includes(c.id)),
    [courses, registeredIds]
  );
  const totalCredit = registered.reduce((sum, c) => sum + c.credit, 0);
  // 시간 정보가 없어 시간표 칸에 안 그려지는 강의
  const unscheduled = registered.filter((c) => c.slots.length === 0);

  // 강의 등록: 시간이 겹치면 등록하지 않는다
  const addCourse = async (course) => {
    if (findConflict(course, registered)) return;
    if (!registeredIds.includes(course.id) &&
        await changeRegistered([...registeredIds, course.id])) setPreview(null);
  };

  // 강의 삭제
  const removeCourse = (id) => changeRegistered(registeredIds.filter((x) => x !== id));

  // 마법사에서 고른 시간표로 현재 시간표를 교체
  const applyWizard = async (ids) => {
    const applied = await changeRegistered(ids);
    if (!applied) return;
    setPreview(null);
    setWizardOpen(false);
  };

  

  return (
    <div className="app uniplan-layout">

      {/* 왼쪽 사이드바 */}
      <aside className="uniplan-sidebar">
        <img className="uniplan-logo" src="/uniplan/logo.svg" alt="UniPlan" width="134" height="105" />

        <nav className="uniplan-menu" aria-label="주 메뉴">
          {PAGES.map(({ id, label, icon = id }) => (
            <button
              key={id}
              type="button"
              className={`uniplan-menu-item${activePage === id ? ' active' : ''}`}
              aria-current={activePage === id ? 'page' : undefined}
              onClick={() => setActivePage(id)}
            >
              <img className="uniplan-menu-icon" src={`/uniplan/${icon}.svg`} alt="" />
              {label}
            </button>
          ))}
        </nav>
        <img className="uniplan-mascot" src="/uniplan/mascot.svg" alt="" width="145" height="197" />
      </aside>

      {/* 오른쪽 전체 콘텐츠 */}
      <div className="uniplan-content">
      <header className="topbar">
        <div className="account-area" onKeyDown={(event) => {
          if (event.key === 'Escape') setAccountOpen(false);
        }}>
          <button type="button" className="account-button" aria-label="계정"
            aria-expanded={accountOpen} aria-controls="account-panel"
            onClick={() => setAccountOpen(!accountOpen)}>
            <img src="/uniplan/account.svg" alt="" width="30" height="34" />
          </button>
          <div className="account-panel" id="account-panel" hidden={!accountOpen}>
          {supabase && user === null && (
            <button className="btn btn-outline btn-sm" onClick={() => {
              setAccountOpen(false);
              setLoginOpen(true);
            }}>
              로그인
            </button>
          )}
          {user && (
            <>
              <span className={'save-status' + (saveState.status === 'error' ? ' save-error' : '')}
                title={saveState.message ?? undefined}>
                {{ loading: '불러오는 중…', saving: '저장 중…', saved: '저장됨', error: '저장 오류' }[saveState.status] ?? ''}
              </span>
              <span className="sub">{user.email}</span>
              <button className="btn btn-ghost btn-sm" onClick={handleSignOut}
                disabled={saveState.status === 'saving' || saveState.status === 'loading'}>로그아웃</button>
            </>
          )}
          {!supabase && <span className="sub">로그인 연결 설정이 필요합니다.</span>}
          {term && <span className="sub">{term.display_name}</span>}
          </div>
        </div>
      </header>
      {user && saveState.status === 'error' && (
        <div className="save-banner" role="alert">
          {saveState.message}
          {!timetableId && (
            <button className="btn btn-outline btn-sm" onClick={() => setSyncAttempt((value) => value + 1)}>
              다시 시도
            </button>
          )}
        </div>
      )}

      {activePage === 'timetable' && (
        <main className="main timetable-page">
          {/* 왼쪽 60% : 시간표 */}
          <section className="card card-timetable">
            <div className="card-head">
              <div className="timetable-heading">
                <img src="/uniplan/timetable.svg" alt="" width="32" height="33" />
                <div>
                <h1 className="card-title">{saved.key === syncKey && saved.title ? saved.title : '시간표 1'}</h1>
                <div className="sub">
                  {registered.length}과목 · {totalCredit}학점
                </div>
                </div>
              </div>
              <div className="btn-row">
                <button className="btn btn-outline" onClick={() => setWizardOpen(true)} disabled={!canEditTimetable}>
                  <img src="/uniplan/wizard.svg" alt="" width="19" height="25" />
                  시간표 마법사
                </button>
                {!searchOpen && (
                  <button className="btn btn-outline" onClick={() => setSearchOpen(true)}>강의 검색</button>
                )}
              </div>
            </div>

            <Timetable
              courses={registered}
              preview={preview}
              onOpenSyllabus={setSyllabus}
              onRemove={canEditTimetable ? removeCourse : undefined}
            />

            {unscheduled.length > 0 && (
              <div className="unscheduled">
                <span className="field-label">시간 미정 강의</span>
                <ul>
                  {unscheduled.map((c) => (
                    <li key={c.id}>
                      <button className="btn btn-ghost btn-sm" onClick={() => setSyllabus(c)}>
                        {c.title}
                      </button>
                      <span className="sub">
                        {c.professor || '교수 미정'} · {c.credit}학점
                      </span>
                      <button
                        className="icon-btn"
                        aria-label={`${c.title} 삭제`}
                        disabled={!canEditTimetable}
                        onClick={() => removeCourse(c.id)}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* 오른쪽 40% : 강의 검색 (항상 표시) */}
          <CourseSearch
            hidden={!searchOpen}
            onClose={() => { setPreview(null); setSearchOpen(false); }}
            courses={courses}
            loadState={{ ...loadState, fromCache: Boolean(cached) }}
            registered={registered}
            canEdit={canEditTimetable}
            onAdd={addCourse}
            onOpenSyllabus={setSyllabus}
            onPreview={setPreview}
          />
        </main>
      )}

      {activePage === 'calendar' && (
        <Calendar
          key={user?.id ?? 'guest'}
          user={user}
          timetableId={timetableId}
          timetableRevision={timetableRevision}
          onRequestLogin={supabase ? () => setLoginOpen(true) : undefined}
        />
      )}

      {activePage === 'syllabus' && (
        <SyllabusCatalog courses={courses} loadState={loadState} onOpenSyllabus={setSyllabus} />
      )}
      {activePage === 'tasks' && (
        <main className="planner-page">
          <h1 className="page-title">할 일</h1>
          <section className="card planner-results">
            <p>할 일 등록과 완료 관리는 준비 중입니다.</p>
          </section>
        </main>
      )}

      {syllabus && <SyllabusModal key={syllabus.id} course={syllabus} onClose={() => setSyllabus(null)} />}
      {wizardOpen && (
        <TimetableWizard courses={courses} onApply={applyWizard} applying={!canEditTimetable}
          applyError={saveState.status === 'error' ? saveState.message : null}
          onClose={() => setWizardOpen(false)} />
      )}
    
      {loginOpen && (
        <LoginModal onClose={() => setLoginOpen(false)} />
      )}

    </div>
  </div> 
);
}
