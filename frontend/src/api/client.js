import { supabase } from '../supabase';

const BASE_URL = import.meta.env.VITE_API_URL ?? '';

export async function apiFetch(path, { params, auth = false, ...options } = {}) {
  const url = new URL(`${BASE_URL}/api/v1${path}`, window.location.origin);
  Object.entries(params ?? {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  });

  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (auth) {
    if (!supabase) throw new Error('Supabase 설정(.env)이 없어 로그인할 수 없습니다.');
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('로그인이 필요합니다.');
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const err = new Error(body?.detail ?? `요청 실패 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}