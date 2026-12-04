import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// .env가 없으면 null: 강의목록·강의계획서는 백엔드를 거치므로 그래도 동작한다.
// (Supabase 클라이언트는 로그인이 필요한 기능에서만 쓴다)
export const supabase =
  supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

if (!supabase) {
  console.warn('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY가 없어 로그인 기능을 쓸 수 없습니다. .env.example을 참고하세요.');
}
