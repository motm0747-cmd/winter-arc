/* ═══════════════════════════════════════════════════════════════════════
 * Winter Arc — 앱 기본 설정
 *
 * FRIDAY Flow 와 같은 Supabase 프로젝트를 쓴다. 같은 계정으로 로그인하고,
 * 데이터는 arc_state 테이블에 따로 저장한다 (supabase/schema.sql).
 *
 * anon key 는 브라우저에 공개되는 것을 전제로 만든 키다. 데이터 보호는
 * RLS 정책이 맡는다 — 로그인한 사용자는 자기 행만 읽고 쓸 수 있다.
 * ❌ 절대 넣지 말 것: service_role / secret 키
 * ═══════════════════════════════════════════════════════════════════════ */
window.ARC_CONFIG = {
  supabaseUrl: 'https://qttsgvmmomjdjqhmlead.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF0dHNndm1tb21qZGpxaG1sZWFkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg2NzUxNTUsImV4cCI6MjEwNDI1MTE1NX0.3iX10MrSbJbPIiNUN5SJQW0zxsPwt9RnXPLCsu3moA0',
  allowCustomProject: false,
  vapidPublic: 'BPep1bWZpopdA2fr5BZWWehvkGot6vMA_kq6dHDEjsb7dt-a4E2cFZBUaLbdh56MlUh5zSu30vb23H4toUooJzo',   // 알림 공개키 — FRIDAY Flow 와 같은 쌍 (공개해도 되는 키)
  pushFunction: 'arc-push',              // 알림 함수 주소 끝부분
  aiFunction: 'ai-flow-ai'               // 서버 AI 함수의 실제 주소 끝부분 (…/functions/v1/ai-flow-ai)
};
