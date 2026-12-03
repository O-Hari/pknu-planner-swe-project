
import { supabase } from '../supabase';

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

const RETRY_DURATION = 120000; // 최대 120초
const RETRY_INTERVAL = 5000;   // 재시도 간격 5초

let wakeUpStarted = false;

// UniPlan 접속 시 FastAPI 서버 깨우기
function wakeUpFastAPI() {
  if (wakeUpStarted || !BASE_URL) return;

  wakeUpStarted = true;

  const healthUrl = `${BASE_URL}/health`;

  // 응답을 읽지 않고 요청만 보내 서버를 깨운다.
  fetch(healthUrl, {
    method: 'GET',
    mode: 'no-cors',
    cache: 'no-store',
  }).catch(() => {
    // 서버가 아직 시작되지 않았을 수 있다.
    // 실제 준비 여부는 아래 GET 재시도로 확인한다.
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function apiFetch(
  path,
  { params, auth = false, ...options } = {}
) {
  // 첫 API 요청이 발생하면 FastAPI 자동 시작 요청
  wakeUpFastAPI();

  const url = new URL(
    `${BASE_URL}/api/v1${path}`,
    window.location.origin
  );

  Object.entries(params ?? {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, v);
    }
  });

  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (auth) {
    if (!supabase) {
      throw new Error('Supabase 설정이 없어 로그인할 수 없습니다.');
    }

    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;

    if (!token) {
      throw new Error('로그인이 필요합니다.');
    }

    headers.Authorization = `Bearer ${token}`;
  }

  const method = (options.method || 'GET').toUpperCase();
  const isGet = method === 'GET';

  const deadline = Date.now() + RETRY_DURATION;

  while (true) {
    try {
      const res = await fetch(url, {
        ...options,
        method,
        headers,
        ...(isGet
          ? { signal: AbortSignal.timeout(20000) }
          : {}),
      });

      if (!res.ok) {
        // GET에서 서버 준비 중 오류만 재시도
        const retryable =
          isGet &&
          [502, 503, 504].includes(res.status) &&
          Date.now() + RETRY_INTERVAL < deadline;

        if (retryable) {
          await sleep(RETRY_INTERVAL);
          continue;
        }

        const body = await res.json().catch(() => null);

        const detail = body?.detail;
        const messages = {
          class_time_conflict: '이미 등록한 강의와 시간이 겹칩니다.',
          different_term: '다른 학기의 강의는 등록할 수 없습니다.',
          syllabus_file_not_found: '강의계획서 파일을 찾을 수 없습니다.',
        };
        const message =
          typeof detail === 'string'
            ? detail
            : messages[detail?.code] ?? `요청 실패 (${res.status})`;

        const err = new Error(message);
        err.status = res.status;
        throw err;
      }

      return res.status === 204 ? null : res.json();

    } catch (err) {
      // 인증 오류·HTTP 오류는 이미 위에서 처리
      if (err.status) throw err;

      // POST/PUT/DELETE는 중복 저장을 방지하기 위해 재시도하지 않음
      if (!isGet) throw err;

      // 네트워크 오류·서버 시작 지연 시 GET만 재시도
      if (Date.now() + RETRY_INTERVAL >= deadline) {
        throw new Error(
          'FastAPI 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',
          { cause: err }
        );
      }

      await sleep(RETRY_INTERVAL);
    }
  }
}
