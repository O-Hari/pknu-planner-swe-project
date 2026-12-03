import { useEffect, useState } from 'react';
import { supabase } from './supabase';

// 현재 로그인한 사용자. 로그인 안 했으면 null, 아직 확인 중이면 undefined.
export function useAuth() {
  const [user, setUser] = useState(supabase ? undefined : null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return user;
}

export async function signIn(email, password) {
  if (!supabase) throw new Error('Supabase 설정(.env)이 없어 로그인할 수 없습니다.');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(loginMessage(error));
}

export async function signUp(email, password) {
  if (!supabase) {
    throw new Error('Supabase 설정이 없어 회원가입할 수 없습니다.');
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
  });

  if (error) throw new Error(error.message);

  return data;
}

export async function signOut() {
  await supabase?.auth.signOut();
}

function loginMessage(error) {
  if (error.code === 'invalid_credentials') return '이메일 또는 비밀번호가 맞지 않습니다.';
  if (error.code === 'email_not_confirmed') return '이메일 인증이 안 된 계정입니다.';
  return error.message;
}
