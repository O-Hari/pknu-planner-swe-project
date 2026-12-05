# 부경대 강의 시간표 및 개인 일정 관리 웹앱

팀 프로젝트 기획 PDF를 바탕으로 프로젝트 목적, 주요 기능과 요구사항을 정리합니다. 실행 방법은 [프론트엔드 README](frontend/README.md)를 참고하세요.

현재 저장소에는 **FastAPI 백엔드, Supabase 데이터베이스 스키마, 공개 강의계획서 PDF 크롤러, 교과목 정보 추출 및 Supabase 동기화 스크립트**가 구현되어 있습니다. API 요청과 응답은 FastAPI의 Swagger UI에서 확인할 수 있습니다.

이 문서는 데이터베이스 설정, API 실행, 강의계획서 수집·검증·적재 방법을 안내합니다. 명령은 모두 **프로젝트 루트 디렉터리**에서 실행합니다.

## 저장소 구조

```text
.
├── .env.example                     # Supabase 환경 변수 예시
├── api/                             # FastAPI 및 API 전용 의존성
├── database/supabase/migrations/
│   ├── 001_core_schema.sql          # 강의·시간표·개인 일정 스키마 및 RLS
│   ├── 002_syllabus_files.sql       # PDF 저장 버킷 및 수집 메타데이터 테이블
│   ├── 003_planner_api.sql          # 강의 카탈로그 연동 및 시간표 충돌 검사
│   └── 004_section_departments.sql  # 분반별 개설 학과 보정 및 자동 동기화
├── scripts/
│   ├── requirements.txt            # Python 의존성
│   ├── syllabus/                   # 공개 목록 조회·PDF 수집·정보 추출
│   └── sync_crawled_syllabi.py      # 로컬 수집 결과 → Supabase 적재
└── crawled_syllabus/                # 실행 시 생성되는 수집 결과 (Git 제외)
```

## 1. Python 실행 환경 준비

- **Python 3.11 이상**: 파일 검증에 `hashlib.file_digest`를 사용합니다.
- **Supabase 프로젝트**: 데이터베이스·Storage 적재에 필요합니다. 로컬 수집·추출·`--dry-run`에는 Supabase 연결 정보가 필요하지 않습니다.
- 학교 공개 조회 시스템과 Supabase에 접근할 수 있는 네트워크 환경이 필요합니다.

Windows PowerShell 기준:

```powershell
python --version
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r scripts/requirements.txt
```

PowerShell 실행 정책으로 가상환경 활성화가 차단되면, 활성화 없이 `.\.venv\Scripts\python.exe -m pip install -r scripts/requirements.txt`를 실행하고 이후 명령의 `python`도 `.\.venv\Scripts\python.exe`로 바꾸면 됩니다.

macOS / Linux에서는 다음과 같이 준비합니다.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r scripts/requirements.txt
```

주요 의존성은 HTTP 요청용 `requests`와 PDF 검증·표 추출용 `PyMuPDF`입니다. Supabase 동기화와 `.env` 로딩은 Python 표준 라이브러리를 사용합니다. 브라우저 자동화 도구나 별도 크롤러 저장소는 필요하지 않습니다.

## 2. Supabase 데이터베이스 설정

### 2-1. 프로젝트 생성 및 SQL 적용

Supabase 프로젝트를 준비한 뒤, 해당 프로젝트의 **SQL Editor**에서 아래 파일 내용을 **순서대로** 실행합니다. 현재 저장소에는 로컬 Supabase 실행 설정이 없으므로 SQL Editor를 이용하는 절차를 기준으로 합니다.

신규 환경은 `001`~`004`를 번호순으로 적용합니다. 기존 `003` 적용 환경은 [004_section_departments.sql](database/supabase/migrations/004_section_departments.sql)을 추가 실행한 뒤 API와 프론트엔드를 재시작하거나 배포합니다. `004`는 이미 저장된 수집 정보로 분반별 개설 학과를 보정하며, 기존 분반 ID와 시간표 연결을 유지합니다. 적용 후 확인 방법은 [API 테스트 가이드](docs/API_TEST_GUIDE.md#분반별-개설-학과-확인)를 참고하세요.

| 순서 | SQL 파일 | 생성·설정 내용 |
|---|---|---|
| 강의 검색 | 강의명·교수명 검색이 정상 동작하고, 확정한 데이터 규모에서 목표 응답시간 이내에 결과를 표시한다. | 개발 데이터셋으로 검색 시나리오 실행 및 응답시간 측정 |
| 시간표 | 이미 선택된 강의와 시간이 겹치면 추가를 차단하고 충돌 이유를 표시한다. | 같은 시간대 강의 선택 및 경계 시간 테스트 |
| 일정 입력 | 필수 입력값이 누락되거나 종료 시각이 시작 시각보다 빠르면 저장하지 않고 필드별 오류를 안내한다. | 유효·무효 입력값 테스트 |
| 캘린더 | 월간·주간 보기에서 강의와 개인 일정을 구분해 표시하고 월·주 이동을 제공한다. | PC·모바일 화면 점검 |
| 데이터 보존 | 새로고침 또는 재로그인 뒤에도 저장된 사용자 데이터가 유지된다. | 저장 후 재접속 확인 |
| 권한 | 로그인 기능을 제공한다면 사용자별 시간표와 개인 일정의 조회·수정 권한을 분리한다. | 다른 사용자 데이터 접근 시도 |
| 호환성 | 팀이 정한 최신 데스크톱·모바일 브라우저에서 핵심 흐름이 동작한다. | 브라우저별 핵심 시나리오 점검 |

## 권장 개발 순서

1. 요구사항과 수락 기준을 팀에서 확정하고 강의·분반·시간표 데이터 계약을 합의합니다.
2. 앱 프레임워크와 Supabase 개발 프로젝트를 정하고 DB 마이그레이션 및 샘플 데이터를 준비합니다.
3. 정적 강의 데이터로 강의 검색, 시간 중복 확인, 시간표 CRUD를 구현합니다.
4. 주간·월간 캘린더와 개인 일정 CRUD를 구현합니다.
5. 강의계획서 수집기의 출처·권한·출력 형식을 확인하고 staging import를 구현합니다.
6. 수집 결과를 검증·적재하고 강의 상세에서 계획서를 표시합니다.
7. 권한, 모바일 레이아웃, 빈 데이터·오류 상태와 성능을 검증한 뒤 배포합니다.

## 저장소 현황

React 프론트엔드는 `frontend/`, FastAPI 백엔드는 `api/`, Supabase 스키마는 `database/supabase/migrations/`에 있습니다. 강의계획서 수집 및 적재 스크립트는 `scripts/`에 있습니다.
