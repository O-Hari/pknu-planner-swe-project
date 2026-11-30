/* Supabase 연결 정보 */
const SUPABASE_URL = 'https://auuifzalacavrjtzqkpy.supabase.co';
const SUPABASE_KEY = 'sb_publishable_h42szKPdtFu5amk-EE9BNQ_F9hW6gXD';


/* 기존 브라우저에 저장된 로그인 정보 제거 */
const authStorageKey =
  `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

localStorage.removeItem(authStorageKey);

/* Supabase 클라이언트 생성 */
const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

// app.js에서도 사용할 수 있게 설정
window.teamSupabase = supabaseClient;

/* HTML 요소 */
const loginDialog = document.getElementById('loginDialog');
const loginForm = document.getElementById('loginForm');
const loginBtn = document.getElementById('loginBtn');
const logoutBtn = document.getElementById('logoutBtn');
const loginStatus = document.getElementById('loginStatus');
const loginError = document.getElementById('loginError');

/* 로그인 상태에 따라 화면 변경 */
function updateLoginUI(user) {
  if (user) {
    loginStatus.textContent = user.email || '로그인됨';
    loginBtn.hidden = true;
    logoutBtn.hidden = false;
  } else {
    loginStatus.textContent = '로그인하지 않음';
    loginBtn.hidden = false;
    logoutBtn.hidden = true;
  }
}

/* 로그인창 열기 */
loginBtn.addEventListener('click', () => {
  loginError.textContent = '';
  loginDialog.showModal();
});

/* 로그인창 닫기 */
document.getElementById('loginCancelBtn').addEventListener(
  'click',
  () => loginDialog.close()
);

/* 이메일 + 비밀번호 로그인 */
loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  loginError.textContent = '';

  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  const { error } = await supabaseClient.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    loginError.textContent = '이메일 또는 비밀번호를 확인하세요.';
    return;
  }

  loginDialog.close();
  loginForm.reset();
});

/* 로그아웃 */
logoutBtn.addEventListener('click', async () => {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert('로그아웃에 실패했습니다.');
  }
});

/* 로그인 상태 변경 감지 */
supabaseClient.auth.onAuthStateChange((event, session) => {
  updateLoginUI(session?.user ?? null);

  if (
    event === 'SIGNED_IN' ||
    event === 'SIGNED_OUT' ||
    event === 'INITIAL_SESSION'
  ) {
    // app.js에서 생성한 캘린더 갱신
    window.refreshTeamCalendar?.();
  }
});

// ===============================
// 회원가입 기능
// ===============================

const signupDialog = document.getElementById('signupDialog');
const signupForm = document.getElementById('signupForm');
const signupMessage = document.getElementById('signupMessage');
const signupSubmitBtn = document.getElementById('signupSubmitBtn');

// 로그인창에서 회원가입창 열기
document.getElementById('openSignupBtn')
  .addEventListener('click', () => {
    loginDialog.close();
    signupForm.reset();
    signupMessage.textContent = '';
    signupMessage.classList.remove('error');
    signupDialog.showModal();
  });

// 회원가입 취소
document.getElementById('signupCancelBtn')
  .addEventListener('click', () => {
    signupDialog.close();
  });

// 회원가입창에서 로그인창으로 돌아가기
document.getElementById('backToLoginBtn')
  .addEventListener('click', () => {
    signupDialog.close();
    loginError.textContent = '';
    loginDialog.showModal();
  });

// 이메일과 비밀번호로 계정 생성
signupForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email =
    document.getElementById('signupEmail').value.trim();

  const password =
    document.getElementById('signupPassword').value;

  const passwordConfirm =
    document.getElementById('signupPasswordConfirm').value;

  signupMessage.textContent = '';
  signupMessage.classList.remove('error');

  // 비밀번호 일치 확인
  if (password !== passwordConfirm) {
    signupMessage.textContent =
      '비밀번호가 일치하지 않습니다.';
    signupMessage.classList.add('error');
    return;
  }

  signupSubmitBtn.disabled = true;
  signupSubmitBtn.textContent = '계정 생성 중...';

  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.origin
      }
    });

    if (error) {
      throw error;
    }

    signupForm.reset();

    if (data.session) {
      // 이메일 인증이 필요 없는 설정
      signupMessage.textContent =
        '회원가입이 완료되었습니다. 로그인되었습니다.';

      signupDialog.close();

    } else {
      // 이메일 인증이 필요한 설정
      signupMessage.textContent =
        '회원가입 요청이 접수되었습니다.\n' +
        '이메일 인증이 필요한 경우 메일함을 확인해 주세요.\n' +
        '인증을 마친 후 로그인할 수 있습니다.';
    }

  } catch (error) {
    console.error('회원가입 오류:', error.message);

    signupMessage.textContent =
      '회원가입에 실패했습니다. ' + error.message;

    signupMessage.classList.add('error');

  } finally {
    signupSubmitBtn.disabled = false;
    signupSubmitBtn.textContent = '계정 만들기';
  }
});
