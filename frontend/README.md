# UniPlan 프론트엔드

부경대 강의를 검색해 시간표를 만들고, 강의계획서와 개인 일정을 확인하는 웹입니다.

- 강의 검색 (강의명 · 교수명 · 과목코드)
  - 필터: 요일 · 학과 · 구분(여러 개 선택, 전공/교양/기타로 묶음) · 수업 시간 범위 · 학점(0~3, 4 이상 / 여러 개 선택)
- 시간표에 강의 등록/삭제, 시간 겹침 검사
- 로그인(Supabase 이메일·비밀번호) 후 시간표 저장 · 불러오기
- 강의계획서 PDF를 창 안에서 바로 보기 (국문/영문)
- 시간표 마법사: 강의 그룹·공강 요일·학점 조건으로 가능한 시간표 자동 생성
- 캘린더: 월간·주간 보기, 시간표 강의 표시, 개인 일정 등록·수정·삭제

## 구조

```
브라우저 (React, :5173)
   │  /api 요청 → vite 프록시
   ▼
백엔드 (FastAPI, :8000)   ← 같은 저장소의 api/
   │
   ▼
Supabase (강의 DB + 강의계획서 PDF 저장소)
```

강의 데이터와 PDF는 모두 **백엔드를 거쳐** 받습니다.
PDF는 비공개 저장소에 있어서 서비스 롤 키를 가진 백엔드만 꺼낼 수 있습니다.

## 실행 방법

### 1. 백엔드 켜기

Supabase에 `database/supabase/migrations`의 SQL을 번호순으로 적용하고 강의 데이터를 준비합니다. 저장소 루트에서 Python 환경을 활성화한 후 실행합니다.

```powershell
python -m pip install -r api/requirements.txt
python -m uvicorn api.main:app --port 8000
```

백엔드 `.env`에 `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`가 있어야 합니다.
서비스 롤 키가 없으면 강의목록은 보이지만 강의계획서 PDF는 열리지 않습니다.

### 2. 프론트엔드 환경변수

`frontend` 디렉터리에서 `.env.example`을 복사해 `.env`를 만들고 백엔드와 동일한 Supabase 프로젝트의 공개 설정값을 채웁니다.

```powershell
copy .env.example .env
```

| 변수 | 설명 |
|---|---|
| `VITE_SUPABASE_URL` | Supabase 프로젝트 주소 |
| `VITE_SUPABASE_ANON_KEY` | anon(공개) 키 |
| `VITE_API_URL` | 배포 시 백엔드 주소. 로컬에서는 비워 둡니다 (vite 프록시가 `127.0.0.1:8000`으로 연결) |

> ⚠️ **서비스 롤 키는 프론트 `.env`에 절대 넣지 마세요.** 브라우저에 그대로 노출됩니다. 백엔드 `.env` 전용입니다.
> `.env`는 `.gitignore`에 들어 있어 깃에 올라가지 않습니다.

### 3. 프론트엔드 켜기

```powershell
npm ci
npm run dev
```

브라우저에서 http://localhost:5173 접속.

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/api/client.js` | 백엔드 호출 공통 함수 (`/api/v1/...`) |
| `src/api/sections.js` | 학기 · 분반 · 강의계획서 API, 학기 전체 분반 불러오기 |
| `src/utils/time.js` | 백엔드 응답 → 화면용 강의 객체 변환(`toCourse`), 교시 → 시각 변환, 시간 겹침 검사 |
| `src/data/courseCache.js` | 강의목록을 브라우저(localStorage)에 저장 |
| `src/components/CourseSearch.jsx` | 오른쪽 강의 검색 + 필터(요일 · 학과 · 구분 · 수업 시간 · 학점) |
| `src/components/MultiPicker.jsx` | 여러 개 고르는 선택 상자 (구분 · 학점 필터에서 사용) |
| `src/supabase.js` | Supabase 클라이언트 (로그인용, anon 키) |
| `src/useAuth.js` | 로그인 상태 훅, 로그인 · 로그아웃 |
| `src/components/LoginModal.jsx` | 로그인 창 |
| `src/api/timetables.js` | 내 시간표 API (불러오기 · 만들기 · 강의 추가/삭제), 로그인 토큰 필요 |
| `src/components/SyllabusModal.jsx` | 강의계획서 창 + PDF 뷰어 |
| `src/components/TimetableWizard.jsx` | 시간표 마법사 |

## 알아둘 점

- 로그인 창에서 이메일로 가입할 수 있습니다. Supabase에서 이메일 확인을 요구하는 경우 메일의 링크를 열고 로그인합니다.
- **저장 확인**: 로그인 후 강의를 등록하면 Supabase의 `timetables`(시간표, `user_id` = 로그인한 유저 UID)와 `timetable_sections`(담은 강의)에 행이 생깁니다. 백엔드가 꺼져 있으면 로그인은 되지만 저장은 안 됩니다 (오른쪽 위에 `저장 오류` 표시).
- **시간 표시**: Supabase Table Editor의 시각은 UTC입니다 (한국 시간 = UTC + 9시간).
- **학년 필터 없음**: 강의목록 API(`/api/v1/sections`)가 대상 학년을 주지 않아 아직 못 넣었습니다. 백엔드가 응답에 학년(`academic_grade`)을 넣어 주면 학점 필터처럼 추가할 수 있습니다.
- **교시 → 시각**: DB에는 수업 시간이 교시로만 저장돼 있습니다. `n교시 = (8+n)시 00분 ~ 50분`(1교시 09:00–09:50)으로 바꾸고, 연속된 교시는 한 블록으로 합칩니다. 학교 규칙이 다르면 `src/utils/time.js`의 `FIRST_PERIOD_HOUR`, `PERIOD_MINUTES`를 고치세요.
- **강의목록 캐시**: 한 번 받은 목록을 브라우저에 저장해 두고 다음 방문 때 바로 보여준 뒤, 뒤에서 최신 목록으로 바꿉니다.
  - 처음 방문 상태를 확인하려면 시크릿 창을 쓰거나, 개발자도구 콘솔에서 `localStorage.removeItem('timetable:courses')` 후 새로고침.
  - `toCourse`나 저장 형식을 바꾸면 `src/data/courseCache.js`의 `VERSION`을 1 올려 주세요.
- **시간표 저장 (로그인)**: 오른쪽 위 `로그인`으로 Supabase 계정(이메일·비밀번호)에 로그인하면, 이 학기 내 시간표를 백엔드(`/api/v1/timetables`)에서 불러오고 강의를 등록·삭제할 때마다 저장합니다. 시간표가 없으면 새로 만들고, 비어 있는데 로그인 전에 담아 둔 강의가 있으면 그걸 올립니다. 로그인하지 않으면 새로고침 때 사라집니다. 코드는 `src/useAuth.js`, `src/api/timetables.js`, `src/components/LoginModal.jsx`.
- **배포**: vite 프록시는 개발 서버에서만 동작합니다. 배포할 때는 호스팅의 rewrites로 `/api/*`를 백엔드로 넘기거나 `VITE_API_URL`을 설정해야 합니다 (후자는 백엔드 CORS 설정 필요).

## 스크립트

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` | 배포용 빌드 (`dist/`) |
| `npm run lint` | ESLint 검사 |
