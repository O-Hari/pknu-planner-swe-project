import { useState } from 'react';

const PAGE_SIZE = 20;

export default function SyllabusCatalog({ courses, loadState, onOpenSyllabus }) {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);

  const results = courses.filter((course) =>
    [course.title, course.professor, course.courseNo].some((value) =>
      value.toLocaleLowerCase('ko').includes(query)
    )
  );
  const lastPage = Math.max(0, Math.ceil(results.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);

  function search(event) {
    event.preventDefault();
    setQuery(draft.trim().toLocaleLowerCase('ko'));
    setPage(0);
  }

  function reset() {
    setDraft('');
    setQuery('');
    setPage(0);
  }

  return (
    <main className="planner-page">
      <h1 className="page-title">강의계획서</h1>
      <section className="card" aria-labelledby="syllabus-search-title">
        <h2 id="syllabus-search-title" className="card-title">강의 검색</h2>
        <form className="syllabus-search" onSubmit={search}>
          <input
            type="search"
            className="input"
            aria-label="강의명, 교수명 또는 교과목 번호"
            placeholder="강의명, 교수명 또는 교과목 번호"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" className="btn btn-primary">검색</button>
          <button type="button" className="btn btn-outline" onClick={reset}>초기화</button>
        </form>
      </section>
      <section className="card planner-results" aria-labelledby="syllabus-results-title">
        <h2 id="syllabus-results-title" className="card-title">검색 결과</h2>
        <p className="sub" role="status">
          {loadState.loading ? '강의 목록을 불러오는 중…' : `${results.length}개 분반`}
        </p>
        {loadState.error && <p className="form-error" role="alert">{loadState.error}</p>}
        {results.length > 0 && (
          <div className="syllabus-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">강의명</th>
                  <th scope="col">교수명</th>
                  <th scope="col">학점</th>
                  <th scope="col">강의계획서</th>
                </tr>
              </thead>
              <tbody>
                {results.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map((course) => (
                  <tr key={course.id}>
                    <th scope="row">
                      {course.title}
                      <span className="sub">{course.courseNo} · {course.section}분반</span>
                    </th>
                    <td>{course.professor || '미정'}</td>
                    <td>{course.credit}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        aria-label={`${course.title} ${course.section}분반 강의계획서 보기`}
                        onClick={() => onOpenSyllabus(course)}
                      >
                        보기
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loadState.loading && !loadState.error && results.length === 0 && <p>검색 결과가 없습니다.</p>}
        {lastPage > 0 && (
          <nav className="btn-row" aria-label="강의계획서 검색 결과 페이지">
            <button className="btn btn-outline btn-sm" disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}>이전</button>
            <span className="sub">{currentPage + 1} / {lastPage + 1}</span>
            <button className="btn btn-outline btn-sm" disabled={currentPage === lastPage}
              onClick={() => setPage(currentPage + 1)}>다음</button>
          </nav>
        )}
      </section>
    </main>
  );
}
