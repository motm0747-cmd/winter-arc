/* 돈 — 근무로 월급 추정, Flow 가계부 읽기, FRIDAY와 저축 목표
 * Flow 데이터는 요약만 이 기기에 30분 보관한다(원본·메모는 저장하지 않음). */
import { esc, num, fmtFull, fmtMD, isYmd, addDays } from '../core.js';
import { ARC } from '../arc.js';
import { calibOf, makeCalib, moneyOf, monthPay, monthTutor, arcIncome, goalCheck, fetchFlow, summarizeFlow, moneyChatPrompt, moneyBriefPrompt, readGoal, weeklyHours, WAGE } from '../money.js';
import { aiReady, aiBlocker, fmtSpeech } from '../friday.js';
import { openChat, runReview } from './chat.js';
import { openSheet, closeSheet, toast, confirmSheet, fmtN } from '../ui.js';

const FLOW_CACHE = 'arc_flow_cache';
const won = (n) => `${fmtN(Math.round(n || 0))}원`;
const man = (n) => { const a = Math.abs(n); return a >= 10000 ? `${(Math.round(n / 1000) / 10).toLocaleString('ko-KR')}만` : fmtN(n); };

export function flowCached() {
  try { const c = JSON.parse(localStorage.getItem(FLOW_CACHE) || 'null'); return c && c.summary ? c : null; } catch (e) { return null; }
}
export async function refreshFlow(ctx, force) {
  const c = flowCached();
  if (!force && c && Date.now() - c.at < 30 * 60e3) return c.summary;
  ctx.flowStatus = { loading: true };
  if (ctx.tab === 'money') ctx.render();
  try {
    const { data, updatedAt } = await fetchFlow();
    const summary = summarizeFlow(data, ctx.today);
    try { localStorage.setItem(FLOW_CACHE, JSON.stringify({ at: Date.now(), updatedAt, summary })); } catch (e) {}
    ctx.flowStatus = { ok: true };
    if (force) toast('Flow 가계부를 불러왔어요');
    return summary;
  } catch (e) {
    ctx.flowStatus = { error: e.message || String(e) };
    return c ? c.summary : null;
  } finally {
    if (ctx.tab === 'money') ctx.render();
  }
}

export function render(ctx) {
  const { state, today } = ctx;
  const m = moneyOf(state);
  const cache = flowCached();
  const flow = cache ? cache.summary : null;
  if (!ctx.flowTried && globalThis.Sync && globalThis.Sync.signedIn && globalThis.Sync.signedIn()) { ctx.flowTried = true; setTimeout(() => refreshFlow(ctx, false), 0); }
  const rows = arcIncome(state, today);
  const next = rows.map((r) => r.work).filter((w) => w.payDate >= today && w.gross > 0).sort((a, b) => (a.payDate < b.payDate ? -1 : 1))[0];
  const gc = goalCheck(state, flow, today);
  const cb = calibOf(state);
  const ai = aiReady(state);

  /* ① FRIDAY 머니 브리핑 */
  const bKey = `money:${today}`, bc = state.aiCache[bKey];
  const busy = ctx.reviewBusy && ctx.reviewBusy[bKey];
  const brief = `<section class="card fr-card">
    <div class="row between"><h2 class="sec">FRIDAY 머니 브리핑</h2>${bc ? `<span class="tiny mute">${new Date(bc.at).getHours()}:${String(new Date(bc.at).getMinutes()).padStart(2, '0')}</span>` : ''}</div>
    ${busy ? '<div class="tiny sub">FRIDAY가 수입과 지출을 보는 중…</div>' : bc ? `<div class="fr-text">${fmtSpeech(bc.text, esc)}</div>` : `<p class="tiny sub">근무 일정으로 계산한 월급, Flow 가계부, 저축 목표를 한 번에 보고 이번 주 할 일을 알려 드려요.</p>`}
    <div class="row gap mt-s"><button class="btn ghost sm grow" data-act="mo-brief" ${busy ? 'disabled' : ''}>${bc ? '다시 브리핑' : '브리핑 받기'}</button><button class="btn primary sm grow" data-act="mo-talk">FRIDAY와 돈 이야기</button></div>
    ${!ai ? `<div class="tiny mute mt-s">${esc(aiBlocker(state))}</div>` : ''}
  </section>`;

  /* ② 다음 월급 */
  const payCard = `<section class="card">
    <div class="row between"><h2 class="sec">다음 알바 급여</h2>${next ? `<span class="badge">${fmtFull(next.payDate)}</span>` : ''}</div>
    ${next ? `<div class="big-num">${won(next.net)}<small>실수령 추정${next.estimated ? ' · 일부 추정' : ''}</small></div>
      <details class="mt-s"><summary class="link tiny">${+next.ym.slice(5)}월 근무분 계산 보기</summary>${payBreak(next)}</details>`
      : '<p class="tiny sub">근무 일정이 아직 없어요. 「나 → 캘린더 연결」에서 아르바이트 캘린더를 알바 역할로 연결하거나, 「이번 주」에서 근무를 넣어 주세요.</p>'}
    <table class="mo-table mt-s"><thead><tr><th>달</th><th>알바 (지급일)</th><th>과외</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${+r.work.ym.slice(5)}월</td><td>${r.work.gross ? `${man(r.work.net)} <span class="mute">(${r.work.payDate.slice(5).replace('-', '/')})</span>${r.work.estimated ? '<sup>추정</sup>' : ''}` : '<span class="mute">–</span>'}</td><td>${r.tutor.pay ? `${man(r.tutor.pay)}${r.tutor.estimated ? '<sup>추정</sup>' : ''}` : '<span class="mute">–</span>'}</td></tr>`).join('')}
    </tbody></table>
    <div class="tiny mute mt-s">앞으로 3주는 캘린더 근무로, 그 뒤는 주당 알바 ${weeklyHours(state, today, 'work')}시간·과외 ${weeklyHours(state, today, 'tutor')}시간으로 추정해요. 실제 급여명세서와 다르면 아래 「급여 설정」을 고쳐 주세요.</div>
  </section>`;

  /* ③ 저축 목표 */
  const goalCard = `<section class="card">
    <div class="row between"><h2 class="sec">저축 목표</h2>${gc ? `<span class="lvl lvl-${gc.level}">${{ ok: '가능', tight: '빠듯', stretch: '조금 부족', hard: '어려움', unknown: '계산 대기' }[gc.level]}</span>` : ''}</div>
    ${gc ? `<div class="row between"><b>${esc(gc.goal.name)}</b><span>${won(gc.goal.amount)} · ${fmtFull(gc.due)}까지</span></div>
      ${gc.goal.why ? `<div class="tiny sub">${esc(gc.goal.why)}</div>` : ''}
      <div class="mo-grid mt-s">
        <div><span>남은 금액</span><b>${man(gc.need)}</b></div>
        <div><span>주당 필요</span><b>${man(gc.perWeek)}</b></div>
        <div><span>들어올 돈</span><b>${man(gc.inc.sum)}</b></div>
        <div><span>나갈 돈(추정)</span><b>${gc.out ? man(gc.out.sum) : '?'}</b></div>
      </div>
      <div class="note ${gc.level === 'hard' || gc.level === 'stretch' ? 'warn' : ''}">${esc(gc.text)}</div>
      <div class="row gap mt-s"><button class="btn ghost sm grow" data-act="mo-goal-edit">직접 고치기</button><button class="btn ghost sm grow" data-act="mo-talk">FRIDAY와 조정</button></div>`
      : `<p class="tiny sub">아직 목표가 없어요. 개강 전까지 얼마를 모을지 FRIDAY와 정해 보세요. 들어올 돈과 Flow 지출을 보고 가능한지 계산해요.</p>
      <div class="row gap mt-s"><button class="btn primary sm grow" data-act="mo-talk">FRIDAY와 목표 정하기</button><button class="btn ghost sm" data-act="mo-goal-edit">직접 입력</button></div>`}
  </section>`;

  /* ④ Flow 가계부 */
  const fs = ctx.flowStatus || {};
  const flowCard = `<section class="card">
    <div class="row between"><h2 class="sec">FRIDAY Flow 가계부</h2><button class="link tiny" data-act="mo-flow" ${fs.loading ? 'disabled' : ''}>${fs.loading ? '불러오는 중…' : '새로고침'}</button></div>
    ${flow ? `<div class="mo-grid">
        <div><span>${+flow.ym.slice(5)}월 지출 (${flow.day}일째)</span><b>${man(flow.cur.exp)}</b></div>
        <div><span>이 속도면 한 달</span><b>${flow.pace ? man(flow.pace) : '–'}</b></div>
        <div><span>최근 3달 평균</span><b>${flow.avgExp ? man(flow.avgExp) : '–'}</b></div>
        <div><span>고정 지출</span><b>${man(flow.fixedExp)}</b></div>
      </div>
      ${flow.topCats.length ? `<ul class="cat-bars mt-s">${flow.topCats.map(([c, a]) => `<li><span>${esc(c)}</span><i style="width:${Math.max(4, Math.round((a / flow.topCats[0][1]) * 100))}%"></i><b>${man(a)}</b></li>`).join('')}</ul>` : ''}
      <div class="tiny mute mt-s">불러온 시각 ${new Date(cache.at).getMonth() + 1}/${new Date(cache.at).getDate()} ${String(new Date(cache.at).getHours()).padStart(2, '0')}:${String(new Date(cache.at).getMinutes()).padStart(2, '0')} · 기록 ${fmtN(flow.txCount)}건 · 읽기만 해요. 지출 기록은 Flow에서.</div>`
      : `<p class="tiny sub">${esc(fs.error || 'Flow와 같은 계정으로 로그인하면 지출을 읽어 와요.')}</p>`}
    ${fs.error && flow ? `<div class="tiny warn-t">${esc(fs.error)} — 저장된 요약을 보여 줘요.</div>` : ''}
  </section>`;

  /* ⑤ 급여 설정 */
  const setCard = `<section class="card"><details><summary class="row between"><h2 class="sec">급여 설정</h2><span class="link tiny">열기</span></summary>
    <div class="grid2 mt-s">
      <label>시급 (원)<input id="mo-hourly" type="number" inputmode="numeric" placeholder="최저임금 ${fmtN(WAGE[2027])}" value="${esc(m.hourly || '')}"></label>
      <label>급여일<input id="mo-payday" type="number" inputmode="numeric" min="1" max="28" value="${m.payDay}"></label>
      <label>과외 시급 (원)<input id="mo-tutor" type="number" inputmode="numeric" value="${m.tutorRate}"></label>
      <label>4대보험 시작일<input id="mo-ins" type="date" value="${esc(m.insuredFrom)}"></label>
      <label>앞으로 주당 알바 시간<input id="mo-ww" type="number" inputmode="decimal" placeholder="최근 평균" value="${m.weeklyWork ?? ''}"></label>
      <label>앞으로 주당 과외 시간<input id="mo-wt" type="number" inputmode="decimal" placeholder="최근 평균" value="${m.weeklyTutor ?? ''}"></label>
    </div>
    <label class="check mt-s"><input type="checkbox" id="mo-break" ${m.unpaidBreak ? 'checked' : ''}> 휴게시간 무급으로 빼기 (4시간↑ 30분, 8시간↑ 1시간)</label>
    <label class="check mt-s"><input type="checkbox" id="mo-night" ${m.nightPay ? 'checked' : ''}> 야간수당 (22~06시 50% 가산 · 5인 이상 사업장)</label>
    <label class="check mt-s"><input type="checkbox" id="mo-hol" ${m.holidayPay ? 'checked' : ''}> 주휴수당 (주 15시간 이상인 주)</label>
    <button class="btn primary block mt" data-act="mo-save">저장</button>
    <h3 class="sec2 mt">급여명세서로 맞추기</h3>
    <p class="tiny sub">실제로 받은 금액(실수령)을 넣으면 그 달은 그 금액으로, 다른 달 추정도 같은 비율로 맞춰요.</p>
    ${cb ? `<div class="row between"><span class="tiny">${+cb.ym.slice(5)}월분 실수령 ${won(cb.actual)} · 보정 ×${cb.ratio}</span><button class="link tiny" data-act="mo-calib-del">보정 지우기</button></div>` : ''}
    <div class="row gap mt-s"><select id="mo-cb-ym" aria-label="달">${rows.filter((r) => r.work.raw > 0).map((r) => `<option value="${r.work.ym}" ${cb && cb.ym === r.work.ym ? 'selected' : ''}>${+r.work.ym.slice(5)}월분</option>`).join('')}</select>
      <input id="mo-cb-amt" type="number" inputmode="numeric" placeholder="받은 금액(원)" class="grow"><button class="btn ghost sm" data-act="mo-calib">맞추기</button></div>
    <div class="tiny mute mt-s">시급을 비우면 2026년 ${fmtN(WAGE[2026])}원 · 2027년 ${fmtN(WAGE[2027])}원(최저임금)으로 계산해요. 4대보험은 국민연금 2027년 5%, 건강보험 3.595%, 장기요양(건보료의 13.9%), 고용보험 0.9% 근로자 몫이에요.</div>
  </details></section>`;

  return brief + payCard + goalCard + flowCard + setCard;
}

function payBreak(p) {
  const d = p.ded;
  return `<ul class="pay-break">
    <li><span>근무 ${fmtN(p.hours, 1)}시간${p.estHours ? ` + 추정 ${fmtN(p.estHours, 1)}시간` : ''}</span><b>${won(p.base + p.estPay)}</b></li>
    ${p.night ? `<li><span>야간수당</span><b>${won(p.night)}</b></li>` : ''}
    ${p.holiday ? `<li><span>주휴수당 (${p.holidayWeeks.length}주${p.holidayWeeks.some((w) => w.est) ? ', 일부 추정' : ''})</span><b>${won(p.holiday)}</b></li>` : ''}
    <li class="sum"><span>세전</span><b>${won(p.gross)}</b></li>
    ${p.insured ? `<li><span>국민연금</span><b>−${won(d.pension)}</b></li><li><span>건강보험</span><b>−${won(d.health)}</b></li><li><span>장기요양</span><b>−${won(d.ltc)}</b></li><li><span>고용보험</span><b>−${won(d.employ)}</b></li>` : '<li><span>4대보험</span><b>없음</b></li>'}
    <li class="sum"><span>실수령 추정</span><b>${won(p.net)}</b></li>
  </ul>${p.notes.map((n) => `<div class="tiny mute">${esc(n)}</div>`).join('')}`;
}

/* ── FRIDAY 와 돈 이야기 (목표 제안 카드 포함) ── */
export function goalCard(g) {
  return `<div class="pp">
    <label class="lbl">이름<input data-k="name" value="${esc(g.name)}" maxlength="20"></label>
    <div class="grid2">
      <label>목표 금액 (원)<input data-k="amount" type="number" inputmode="numeric" value="${g.amount}"></label>
      <label>기한<input data-k="due" type="date" value="${esc(g.due)}"></label>
      <label>이미 모은 돈<input data-k="start" type="number" inputmode="numeric" value="${g.start || 0}"></label>
    </div>
    ${g.why ? `<div class="tiny sub mt-s">${esc(g.why)}</div>` : ''}
  </div>`;
}
export function readGoalCard(el, base, today) {
  const v = (k) => el.querySelector(`[data-k="${k}"]`)?.value;
  return readGoal({ goal: { name: v('name') || base.name, amount: v('amount'), due: v('due'), start: v('start'), why: base.why } }, today);
}
export function openMoneyTalk(ctx) {
  openChat(ctx, {
    topic: 'money',
    title: '돈 이야기',
    sub: '수입 추정·Flow 지출·저축 목표를 보고 이야기해요. 목표 제안은 고쳐서 적용할 수 있어요.',
    chips: ['개강 전까지 저축 목표 정하자', '이번 달 어디서 줄일까', '1월부터 주 3회면 얼마야?', '목표가 너무 빡빡해'],
    prompt: (hist, user) => moneyChatPrompt(ctx.state, flowCached()?.summary || null, ctx.today, hist, user),
    read: (json) => readGoal(json, ctx.today),
    card: (g) => goalCard(g),
    apply: (g, el) => {
      const ng = readGoalCard(el, g, ctx.today);
      if (!ng) { toast('금액(1만 원 이상)과 기한을 확인해 주세요'); return false; }
      ctx.state.money = { ...(ctx.state.money || {}), goal: { ...ng, at: new Date().toISOString() } };
      ctx.save(); toast('저축 목표를 정했어요. 「돈」 탭에서 가능성을 계속 볼게요.', 3200);
      return true;
    }
  });
}
function openGoalEdit(ctx) {
  const m = moneyOf(ctx.state);
  const g = m.goal || { name: '개강 전 저축', amount: 1000000, due: ARC.end, start: 0 };
  openSheet(`<h3 class="sheet-title">저축 목표</h3>${goalCard(g)}
    <div class="row gap mt">${m.goal ? '<button class="btn ghost" id="gl-del">삭제</button>' : ''}<button class="btn primary grow" id="gl-save">저장</button></div>`, {
    onMount: (el) => {
      el.querySelector('#gl-save').onclick = () => {
        const ng = readGoalCard(el, g, ctx.today);
        if (!ng) { toast('금액(1만 원 이상)과 기한을 확인해 주세요'); return; }
        ctx.state.money = { ...(ctx.state.money || {}), goal: { ...ng, at: new Date().toISOString() } };
        ctx.save(); closeSheet(true); ctx.render(); toast('저장했어요');
      };
      const del = el.querySelector('#gl-del');
      if (del) del.onclick = () => confirmSheet('저축 목표를 지울까요?', '', '지우기', () => { ctx.state.money = { ...(ctx.state.money || {}), goal: null }; ctx.save(); ctx.render(); });
    }
  });
}

export const actions = {
  'mo-talk': (ctx) => { refreshFlow(ctx, false); openMoneyTalk(ctx); },
  'mo-brief': async (ctx) => {
    const flow = await refreshFlow(ctx, false);
    runReview(ctx, `money:${ctx.today}`, '', moneyBriefPrompt(ctx.state, flow, ctx.today), () => { if (ctx.tab === 'money') ctx.render(); });
  },
  'mo-flow': (ctx) => refreshFlow(ctx, true),
  'mo-calib': (ctx) => {
    const ym = document.getElementById('mo-cb-ym')?.value, amt = document.getElementById('mo-cb-amt')?.value;
    if (!ym) { toast('근무 기록이 있는 달이 없어요'); return; }
    const r = makeCalib(ctx.state, ym, amt, ctx.today);
    if (r.error) { toast(r.error, 4200); return; }
    ctx.state.money = { ...(ctx.state.money || {}), calib: r.calib };
    ctx.save(); ctx.render(); toast(`맞췄어요 — 추정 ${won(r.calib.est)} → 실제 ${won(r.calib.actual)} (×${r.calib.ratio})`, 4200);
  },
  'mo-calib-del': (ctx) => { const m = { ...(ctx.state.money || {}) }; delete m.calib; ctx.state.money = m; ctx.save(); ctx.render(); toast('보정을 지웠어요'); },
  'mo-goal-edit': (ctx) => openGoalEdit(ctx),
  'mo-save': (ctx) => {
    const g = (id) => document.getElementById(id);
    const n = (id) => { const v = g(id).value.trim(); return v === '' ? null : num(v); };
    const hourly = n('mo-hourly');
    if (hourly != null && (hourly < 5000 || hourly > 100000)) { toast('시급을 확인해 주세요'); return; }
    const ins = g('mo-ins').value;
    ctx.state.money = {
      ...(ctx.state.money || {}),
      hourly, payDay: n('mo-payday') ?? 10, tutorRate: n('mo-tutor') ?? 30000,
      insuredFrom: isYmd(ins) ? ins : '', weeklyWork: n('mo-ww'), weeklyTutor: n('mo-wt'),
      unpaidBreak: g('mo-break').checked, nightPay: g('mo-night').checked, holidayPay: g('mo-hol').checked
    };
    ctx.save(); ctx.render(); toast('급여 설정을 저장했어요');
  }
};
