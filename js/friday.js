/* ═══════════════════════════════════════════════════════════════════════
 * FRIDAY — AI 대화 엔진
 *
 * 원칙
 *  · 계산은 규칙이 한다(칼로리 범위, 월급, 저축 가능성). AI 는 그 숫자를 보고
 *    대화하고, 제안하고, 설명한다. AI 가 낸 숫자는 앱이 안전 범위를 다시 확인한다.
 *  · 제안은 ```json 블록으로 받는다. 사용자가 「적용」을 눌러야 반영된다.
 *  · 서버 함수의 프롬프트 한도(12,000자)에 맞춰 오래된 대화부터 줄인다.
 *  · 체크인 메모(일기)는 절대 보내지 않는다.
 * ═══════════════════════════════════════════════════════════════════════ */
import { uid } from './core.js';

export const PROMPT_MAX = 11500;
export const CHAT_KEEP = 40;               // 주제별로 남기는 대화 수

export const PERSONA = `너는 사용자의 개인 AI 비서 FRIDAY다. 아이언맨의 FRIDAY처럼 침착하고 간결하며 유능하다. 호칭은 "보스". 존댓말(~요/~습니다)을 쓰고, 이모지·과장·영어 섞기는 하지 않는다. 완벽보다 지속을 중시하고, 실패한 날을 탓하지 않고 작게 다시 시작하게 돕는다. 의학적 진단·처방이나 투자 권유는 하지 않는다. 없는 사실을 지어내지 않는다. 숫자는 아래 [사실]에서만 가져온다.`;

export function aiReady(state) {
  const sy = globalThis.Sync;
  return !!(state && state.settings && state.settings.ai && sy && sy.aiReady && sy.aiReady());
}
export function aiBlocker(state) {
  if (!state.settings.ai) return '「나」에서 AI 사용을 켜 주세요.';
  const sy = globalThis.Sync;
  if (!sy || !sy.aiReady || !sy.aiReady()) return 'FRIDAY와 대화하려면 「나」에서 로그인해 주세요.';
  return '';
}

export async function ask(prompt) {
  const sy = globalThis.Sync;
  if (!sy || !sy.callAI) throw new Error('AI 모듈을 불러오지 못했어요');
  const p = prompt.length > PROMPT_MAX ? prompt.slice(0, PROMPT_MAX) : prompt;
  const text = String(await sy.callAI(p) || '').trim();
  if (!text) throw new Error('FRIDAY가 빈 답을 보냈어요. 잠시 뒤 다시 해 주세요.');
  return text;
}

/* 답에서 JSON 블록 꺼내기 — ```json … ``` 우선, 없으면 마지막 { … } 덩어리 */
export function extractJson(text) {
  const s = String(text || '');
  const fence = [...s.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1]);
  const cands = fence.length ? fence.reverse() : [];
  if (!cands.length) {
    const end = s.lastIndexOf('}');
    if (end > -1) {
      let depth = 0;
      for (let i = end; i >= 0; i--) {
        if (s[i] === '}') depth++;
        else if (s[i] === '{') { depth--; if (depth === 0) { cands.push(s.slice(i, end + 1)); break; } }
      }
    }
  }
  for (const c of cands) {
    try { const o = JSON.parse(c.trim()); if (o && typeof o === 'object') return o; } catch (e) { /* 다음 후보 */ }
  }
  return null;
}
/* 화면에 보일 말 — JSON 블록은 빼고 */
export function speech(text) {
  return String(text || '')
    .replace(/```(?:json)?[\s\S]*?```/gi, '')
    .replace(/\{[\s\S]*"(?:proposal|meal|goal|action)"[\s\S]*\}\s*$/i, '')
    .replace(/\n{3,}/g, '\n\n').trim();
}

/* ── 대화 기록 (state.chat: 주제별 메시지) ── */
export function chatOf(state, topic) {
  return (state.chat || []).filter((m) => m.topic === topic).sort((a, b) => (a.at < b.at ? -1 : 1));
}
export function pushChat(state, topic, role, text, extra = {}) {
  const m = { id: uid(), topic, role, text: String(text).slice(0, 4000), at: new Date().toISOString(), ...extra };
  state.chat = state.chat || [];
  state.chat.push(m);
  const mine = chatOf(state, topic);
  if (mine.length > CHAT_KEEP) {
    const drop = new Set(mine.slice(0, mine.length - CHAT_KEEP).map((x) => x.id));
    state.chat = state.chat.filter((x) => !drop.has(x.id));
  }
  return m;
}
export function clearChat(state, topic) {
  state.chat = (state.chat || []).filter((m) => m.topic !== topic);
}

/* 대화 프롬프트 조립 — 한도를 넘으면 오래된 대화부터 뺀다 */
export function buildChat({ role, facts, rules, history, user, task }) {
  const head = `${PERSONA}\n${role}\n\n[사실]\n${facts}\n\n[규칙]\n${rules}`;
  const tail = `${user ? `\n보스: ${user}` : ''}\n\n[지금 할 일]\n${task}\nFRIDAY:`;
  const lines = (history || []).map((m) => `${m.role === 'me' ? '보스' : 'FRIDAY'}: ${m.role === 'fri' ? speech(m.text) : m.text}${m.proposal ? ' [제안 카드를 보냈음]' : ''}`);
  let hist = '';
  for (let i = lines.length - 1; i >= 0; i--) {
    const next = lines[i] + '\n' + hist;
    if ((head + '\n\n[지난 대화]\n' + next + tail).length > PROMPT_MAX) break;
    hist = next;
  }
  return `${head}${hist ? `\n\n[지난 대화]\n${hist.trim()}` : ''}${tail}`;
}

/* 화면에 보여 줄 AI 문장 (간단한 줄바꿈·글머리) */
export function fmtSpeech(text, esc) {
  return speech(text).split(/\n+/).map((l) => l.trim()).filter(Boolean)
    .map((l) => /^[•\-*·]\s*/.test(l) ? `<li>${esc(l.replace(/^[•\-*·]\s*/, ''))}</li>` : `<p>${esc(l)}</p>`)
    .join('').replace(/(<li>.*?<\/li>)+/g, (m) => `<ul>${m}</ul>`);
}
