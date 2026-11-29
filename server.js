
const express = require('express');
const path = require('path');

const app = express();

// JSON 요청 처리
app.use(express.json());

// HTML, CSS, JavaScript 파일 제공
app.use(express.static(path.join(__dirname, 'public')));

// FastAPI 서버 주소
// 로컬: http://127.0.0.1:8000
// Render: TEAM_API_URL 환경변수 사용
const TEAM_API_URL = (
  process.env.TEAM_API_URL || 'http://127.0.0.1:8000'
).replace(/\/$/, '');

// FastAPI 프록시
// GET, POST, PUT, PATCH, DELETE 모두 전달
app.all('/api/team/*path', async (req, res) => {
  const authorization = req.get('authorization');

  // 로그인 토큰 확인
  if (!authorization?.startsWith('Bearer ')) {
    return res.status(401).json({
      error: '로그인이 필요합니다.'
    });
  }

  try {
    // 요청 경로 구성
    const segments = req.params.path;

    const apiPath = Array.isArray(segments)
      ? segments.join('/')
      : segments;

    const url = new URL(`/api/v1/${apiPath}`, TEAM_API_URL);

    // 쿼리 파라미터 전달
    for (const [key, value] of Object.entries(req.query)) {
      if (typeof value === 'string') {
        url.searchParams.set(key, value);
      }
    }

    // FastAPI 요청 옵션
    const options = {
      method: req.method,
      headers: {
        Authorization: authorization
      },
      signal: AbortSignal.timeout(90000)
    };

    // 등록·수정 요청은 JSON 본문 전달
    if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(req.body ?? {});
    }

    // FastAPI 호출
    const response = await fetch(url, options);

    // DELETE 성공: 응답 본문 없음
    if (response.status === 204) {
      return res.sendStatus(204);
    }

    const result = await response.text();

    res.status(response.status);

    const contentType = response.headers.get('content-type');

    if (contentType) {
      res.set('Content-Type', contentType);
    }

    return res.send(result);

  } catch (error) {
    console.error('FastAPI 연결 오류:', error);

    return res.status(502).json({
      error: 'FastAPI 서버 연결에 실패했습니다.'
    });
  }
});

// Render 포트 또는 로컬 3000번 포트 사용
const PORT = process.env.PORT || 3000;

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});
