/* FRIDAY — 어느 화면에서든 여는 하나의 대화창
 * 오늘 계획·식단·돈·마음(공유를 켰을 때만) 요약을 함께 보고, 보스의 말에 맞는 일을 한다:
 *   식단 목표 제안 · 저축 목표 · 작은 행동 · 식사 기록.  각 제안은 해당 영역의 규칙으로 다시 검증된다.
 * 메모(일기)·문항별 답·일정 제목·가계부 메모는 보내지 않는다. */
import { esc, uid, fmtMD, fmtFull, day as dayOf } from '../core.js';
import { buildChat } from '../friday.js';
import { morningReport } from '../coach.js';
import { nutritionFacts, readProposal, readMeal } from '../nutrition.js';
import { moneyFacts, readGoal } from '../money.js';
import { mindFacts, readAction, addAction, crisisIn, CRISIS_TEXT, KINDS } from '../mind.js';
import { proteinOf } from '../health.js';
import { proteinTarget } from '../plan.js';
import { openChat } from './chat.js';
import { periodCard, mountPeriodCard, applyFood } from './food.js';
import { flowCached, goalCard, readGoalCard } from './money.js';
import { helpHtml } from './mind.js';
import { toast } from '../ui.js';

const cut = (s, n) => (s.length > n ? s.slice(0, n) + '\n…(줄임)' : s);
const SLOTS = ['아침', '점심', '저녁', '간식'];

export function hubFacts(ctx) {
  const { state, today, hour } = ctx;
  const rep = morningReport(state, today, null, hour);
  const plan = rep.sections.map((s) => `[${s.title}] ${(s.aiLines || s.lines).join(' / ')}`).join('\n');
  return [
    `지금 ${today} ${hour}시. ${rep.status}`,
    cut(plan, 1800),
    '── 식단 ──', cut(nutritionFacts(state, today), 2200),
    '── 돈 ──', cut(moneyFacts(state, flowCached()?.summary || null, today), 1800),
    '── 마음 ──', cut(mindFacts(state, today), 1500)
  ].join('\n');
}

const RULES = [
  '보스의 말이 어느 영역(운동·식단·돈·마음·일정)인지 알아듣고 그 영역의 코치처럼 답한다. 짧게, 할 일 위주로.',
  '숫자는 [사실]에서만. 모르면 모른다고 하고, 해당 탭에서 확인하자고 한다.',
  '죽음·자해 이야기가 나오면 안전을 먼저: 109·1577-0199·119 를 안내하고 사람에게 연락하길 권한다.',
  '진단·처방·투자 권유는 하지 않는다.',
  '아래 중 하나가 딱 맞을 때만, 설명 뒤에 JSON 하나를 붙인다 (아니면 JSON 없이 대화):',
  '· 식사를 기록해 달라고 하면 → ```json\n{"meal":{"slot":"아침|점심|저녁|간식","kind":"clean|normal|free","items":[{"name":"음식","p":0,"kcal":0}],"note":"추정 근거"}}\n```  (한국 일반 1인분 기준 단백질 g·kcal 추정)',
  '· 식단 목표를 바꾸자고 하면 → ```json\n{"proposal":{"periods":[{"from":"YYYY-MM-DD","to":"YYYY-MM-DD","label":"이름","kcal":0,"protein":0,"fat":0,"why":"이유"}],"checkin":"YYYY-MM-DD"}}\n```',
  '· 저축 목표를 정하자고 하면 → ```json\n{"goal":{"name":"이름","amount":0,"due":"YYYY-MM-DD","start":0,"why":"이유"}}\n```',
  '· 오늘~7일 안에 할 아주 작은 행동(10분 안팎)을 함께 정하면 → ```json\n{"action":{"text":"행동","when":"YYYY-MM-DD","min":10,"kind":"move|rest|connect|reframe|sleep|joy","why":"이유"}}\n```'
].join('\n');

export function hubPrompt(ctx, history, user) {
  const first = !history.length && !user;
  return buildChat({
    role: '지금은 보스의 종합 비서다. 운동·식단·돈·마음을 한눈에 보고 가장 도움이 되는 한두 가지를 짚는다.',
    facts: hubFacts(ctx),
    rules: RULES,
    history, user,
    task: first
      ? '대화를 시작한다. 오늘 가장 중요한 것 한두 가지를 2문장으로 짚고 "무엇을 도와드릴까요?" 식으로 묻는다. JSON 은 붙이지 않는다.'
      : (crisisIn(user) ? '보스가 위기 표현을 했다. 앱이 이미 상담 번호를 보여 줬다. 공감하고 지금 안전한지 묻는다. JSON 은 붙이지 않는다.' : '보스의 말에 답한다.')
  });
}

/* AI 의 JSON → 영역별 규칙으로 검증한 제안 */
export function readHub(ctx, json) {
  if (!json || typeof json !== 'object') return null;
  const { state, today } = ctx;
  if (json.meal) { const m = readMeal(json, slotNow(ctx.hour)); return m ? { type: 'meal', meal: m } : null; }
  if (json.proposal || json.periods) { const p = readProposal(state, today, json); return p ? { type: 'nutri', prop: p } : null; }
  if (json.goal) { const g = readGoal(json, today); return g ? { type: 'goal', goal: g } : null; }
  if (json.action) { const a = readAction(json, today); return a ? { type: 'action', action: a } : null; }
  return null;
}
function slotNow(h) { return h < 10 ? '아침' : h < 15 ? '점심' : h < 21 ? '저녁' : '간식'; }

function card(ctx, x) {
  if (x.type === 'nutri') return `<div class="tiny fr-tag">식단 목표</div>${periodCard(x.prop)}`;
  if (x.type === 'goal') return `<div class="tiny fr-tag">저축 목표</div>${goalCard(x.goal)}`;
  if (x.type === 'action') {
    const a = x.action;
    return `<div class="tiny fr-tag">작은 행동</div><div class="pp"><div class="row between"><b>${esc(a.text)}</b><span class="tiny mute">${a.date === ctx.today ? '오늘' : fmtFull(a.date)} · ${a.min}분</span></div>${a.why ? `<div class="tiny sub">${esc(a.why)}</div>` : ''}<div class="tiny mute">${esc(KINDS[a.kind] || '')}</div></div>`;
  }
  const m = x.meal;
  const p = m.items.reduce((s, i) => s + i.p, 0), k = m.items.reduce((s, i) => s + i.kcal, 0);
  return `<div class="tiny fr-tag">식사 기록 · ${esc(m.slot)}</div><div class="pp"><ul class="dots">${m.items.map((i) => `<li>${esc(i.name)} — 단백질 ${i.p}g · ${i.kcal}kcal</li>`).join('')}</ul>
    <div class="row between"><span class="tiny sub">합계</span><b>${p}g · ${k}kcal</b></div>${m.note ? `<div class="tiny mute">${esc(m.note)}</div>` : ''}
    <div class="tiny mute">양이 다르면 적용 뒤 식단 탭에서 고칠 수 있어요.</div></div>`;
}

function apply(ctx, x, el) {
  const { state, today } = ctx;
  if (x.type === 'nutri') return applyFood(ctx, 'friday')(x.prop, el);
  if (x.type === 'goal') {
    const ng = readGoalCard(el, x.goal, today);
    if (!ng) { toast('금액(1만 원 이상)과 기한을 확인해 주세요'); return false; }
    state.money = { ...(state.money || {}), goal: { ...ng, at: new Date().toISOString() } };
    ctx.save(); toast('저축 목표를 정했어요.'); return true;
  }
  if (x.type === 'action') { addAction(state, x.action); ctx.save(); toast('작은 행동을 정했어요. 「오늘」에 보여요.'); return true; }
  const m = x.meal;
  const p = m.items.reduce((s, i) => s + i.p, 0), kcal = m.items.reduce((s, i) => s + i.kcal, 0);
  dayOf(state, today).meals.push({ id: uid(), slot: SLOTS.includes(m.slot) ? m.slot : slotNow(ctx.hour), kind: m.kind, p, kcal, items: m.items.map((i) => i.name), memo: '', ai: true, at: new Date().toISOString() });
  ctx.save();
  const after = proteinOf(state.days[today]), pt = proteinTarget(state, today);
  toast(`기록했어요 · 단백질 ${after}/${pt}g`);
  return true;
}

export function openFriday(ctx) {
  const share = ctx.state.settings.mindAI === true;
  openChat(ctx, {
    topic: 'friday',
    title: '무엇이든 FRIDAY에게',
    sub: '운동·식단·돈·마음 무엇이든. 식사 기록, 목표 변경, 작은 행동도 여기서 바로 해요.',
    chips: ['오늘 뭐부터 하지?', '점심 제육덮밥 먹었어 기록해 줘', '이번 주 너무 바빠', '오늘 좀 지쳤어', '이번 달 돈 괜찮아?'],
    privacy: `대화와 오늘 계획·식단·돈 요약${share ? '·마음 점수 요약' : ''}이 AI(Gemini, 무료 등급)로 보내져요. 메모·일정 제목·가계부 메모는 보내지 않아요.`,
    guard: (t) => (crisisIn(t) ? CRISIS_TEXT : ''),
    safetyHtml: () => helpHtml(true),
    prompt: (hist, user) => hubPrompt(ctx, hist, user),
    read: (json) => readHub(ctx, json),
    card: (x) => card(ctx, x),
    mountCard: (el) => { if (el.querySelector('.pp[data-i]')) mountPeriodCard(ctx)(el); },
    apply: (x, el) => apply(ctx, x, el)
  });
}
