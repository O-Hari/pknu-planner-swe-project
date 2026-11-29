
const express = require('express');
const path = require('path');

const app = express();

// JSON 요청 처리
app.use(express.json());

// HTML, CSS, JavaScript 제공
app.use(express.static(path.join(__dirname, 'public')));

// FastAPI 서버 주소
const TEAM_API_URL = (
  process.env.TEAM_API_URL || 'http://127.0.0.1:8000'
).replace(/\/$/, '');

// 잠시 대기하는 함수
const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

// FastAPI 요청 함수
// GET 요청만 일시적인 연결 오류 발생 시 재시도
async function fetchFastAPI(url, options) {
  const isGet = options.method === 'GET';

  // GET은 최대 9회 시도, 그 외 요청은 1회
  const maxAttempts = isGet ? 9 : 1;

  // GET 재시도는 최대 약 90초 이내
  const deadline = Date.now() + 90000;

  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const remaining = deadline - Date.now();

    if (remaining <= 0) {
      break;
    }

    try {
      // 재시도할 때마다 새로운 타임아웃 생성
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(
          isGet
            ? Math.min(20000, remaining)
            : 90000
        )
      });

      // 정상 응답 또는 재시도 대상이 아닌 오류
      const retryableStatus = [502, 503, 504]
        .includes(response.status);

      if (!isGet || !retryableStatus) {
        return response;
      }

      // 마지막 시도이거나 시간이 부족하면 응답 반환
      if (
        attempt === maxAttempts ||
        deadline - Date.now() <= 8000
      ) {
        return response;
      }

      console.warn(
        `FastAPI GET 재시도 ${attempt}/${maxAttempts}`,
        `상태 코드: ${response.status}`
      );

      // 실패 응답의 연결 정리
      await response.body?.cancel();

    } catch (error) {
      lastError = error;

      console.warn(
        `FastAPI 연결 오류 (${attempt}/${maxAttempts}):`,
        error.message
      );

      // POST, PUT, DELETE는 자동 재시도하지 않음
      if (!isGet || attempt === maxAttempts) {
        throw error;
      }
    }

    const waitMs = Math.min(
      8000,
      deadline - Date.now()
    );

    if (waitMs <= 0) {
      break;
    }

    await sleep(waitMs);
  }

  throw lastError || new Error(
    'FastAPI 재시도 시간이 초과되었습니다.'
  );
}

// Express → FastAPI 프록시
app.all('/api/team/*path', async (req, res) => {
  const authorization = req.get('authorization');

  // 로그인 토큰 확인
  if (!authorization?.startsWith('Bearer ')) {
    return res.status(401).json({
      error: '로그인이 필요합니다.'
    });
  }

  try {
    // 요청 URL 생성
    const segments = req.params.path;

    const apiPath = Array.isArray(segments)
      ? segments.join('/')
      : segments;

    const url = new URL(
      `/api/v1/${apiPath}`,
      TEAM_API_URL
    );

    // 쿼리 파라미터 전달
    for (const [key, value] of Object.entries(req.query)) {
      if (typeof value === 'string') {
        url.searchParams.set(key, value);
      }
    }

    // 요청 옵션
    const options = {
      method: req.method,
      headers: {
        Authorization: authorization
      }
    };

    // 등록·수정 요청 본문 전달
    if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(req.body ?? {});
    }

    // FastAPI 요청 (GET 자동 재시도)
    const response = await fetchFastAPI(url, options);

    // DELETE 성공: 204 No Content
    if (response.status === 204) {
      return res.sendStatus(204);
    }

    const result = await response.text();

    res.status(response.status);

    const contentType =
      response.headers.get('content-type');

    if (contentType) {
      res.set('Content-Type', contentType);
    }

    return res.send(result);

  } catch (error) {
    console.error('FastAPI 최종 연결 실패:', error);

    return res.status(502).json({
      error: 'FastAPI 서버 연결에 실패했습니다.'
    });
  }
});

// Express에서 FastAPI 서버의 상태만 직접 확인하기 위한 api
app.get('/api/debug/team-health', async (req, res) => {
  try {
    const url = new URL('/health', TEAM_API_URL);

    const response = await fetch(url, {
      signal: AbortSignal.timeout(90000)
    });

    const body = await response.text();

    console.log('FastAPI health 응답:', response.status);

    return res.json({
      targetHost: url.hostname,
      status: response.status,
      body: body.slice(0, 200)
    });

  } catch (error) {
    console.error('FastAPI health 연결 실패:', error);

    return res.status(502).json({
      error: error.message,
      cause: error.cause?.code || null
    });
  }
});

// Render 또는 로컬 포트 사용
const PORT = process.env.PORT || 3000;

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});
