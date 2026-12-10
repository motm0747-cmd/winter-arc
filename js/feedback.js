/* FRIDAY 답 피드백 — 이상한 답(👎)과 형식이 깨진 답(자동)을 이 기기에만 모아 둔다.
 * 「나 → FRIDAY」에서 복사해 개발 대화에 붙여 넣으면 프롬프트를 다듬는 데 쓴다.
 * 동기화하지 않는다. 보스가 쓴 말은 넣지 않고 FRIDAY 의 답만 남긴다. */
const KEY = 'arc_ai_feedback';
const MAX = 40;

export function feedbackList() {
  try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}
export function logFeedback(kind, topic, text) {
  const l = feedbackList();
  l.push({ at: new Date().toISOString(), kind, topic: String(topic || ''), text: String(text || '').slice(0, 900) });
  try { localStorage.setItem(KEY, JSON.stringify(l.slice(-MAX))); } catch (e) {}
}
export function clearFeedback() { try { localStorage.removeItem(KEY); } catch (e) {} }
export function feedbackText() {
  return feedbackList().map((f, i) => `#${i + 1} [${f.kind === 'bad' ? '이상한 답' : '형식 오류'} · ${f.topic} · ${f.at.slice(0, 16).replace('T', ' ')}]\n${f.text}`).join('\n\n');
}
/* JSON 을 붙이려 한 흔적이 있는데 앱이 못 읽었는지 */
export const triedJson = (text) => /```json|\{\s*"(proposal|goal|action|meal|periods)"/i.test(String(text || ''));
