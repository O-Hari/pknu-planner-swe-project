
import { useState } from 'react';
import { signIn, signUp } from '../useAuth';

export default function LoginModal({ onClose }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const isSignup = mode === 'signup';

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    setError(null);
    setMessage(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;

    setError(null);
    setMessage(null);

    if (isSignup && password !== confirmPassword) {
      setError('비밀번호가 일치하지 않습니다.');
      return;
    }

    if (isSignup && password.length < 6) {
      setError('비밀번호는 6자 이상이어야 합니다.');
      return;
    }

    setBusy(true);

    try {
      if (isSignup) {
        const data = await signUp(email.trim(), password);

        if (data.session) {
          onClose();
        } else {
          setMessage(
            '회원가입 요청이 완료되었습니다. 이메일 인증을 위해 메일함을 확인해 주세요.'
          );
          setMode('login');
          setPassword('');
          setConfirmPassword('');
        }
      } else {
        await signIn(email.trim(), password);
        onClose();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <form
        className="dialog login"
        role="dialog"
        aria-modal="true"
        aria-label={isSignup ? '회원가입' : '로그인'}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <div className="dialog-head">
          <div>
            <div className="eyebrow">PKNU</div>
            <h3 className="dialog-title">
              {isSignup ? '회원가입' : '로그인'}
            </h3>
          </div>

          <button
            type="button"
            className="icon-btn"
            aria-label="닫기"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <label className="field">
          <span className="field-label">이메일</span>
          <input
            className="input"
            type="email"
            autoComplete="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>

        <label className="field">
          <span className="field-label">비밀번호</span>
          <input
            className="input"
            type="password"
            autoComplete={
              isSignup ? 'new-password' : 'current-password'
            }
            minLength={isSignup ? 6 : undefined}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {isSignup && (
          <label className="field">
            <span className="field-label">
              비밀번호 확인
            </span>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) =>
                setConfirmPassword(e.target.value)
              }
            />
          </label>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {message && (
          <p role="status" style={{ color: '#2563eb' }}>
            {message}
          </p>
        )}

        <div className="dialog-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
          >
            취소
          </button>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy}
          >
            {busy
              ? '처리 중…'
              : isSignup
                ? '회원가입'
                : '로그인'}
          </button>
        </div>

        <div style={{ textAlign: 'center', fontSize: '0.875rem' }}>
          {isSignup ? '이미 계정이 있으신가요?' : '계정이 없으신가요?'}
          {' '}
          <button
            type="button"
            onClick={() =>
              changeMode(isSignup ? 'login' : 'signup')
            }
            style={{
              border: 'none',
              background: 'none',
              color: '#2563eb',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {isSignup ? '로그인' : '회원가입'}
          </button>
        </div>
      </form>
    </div>
  );
}
