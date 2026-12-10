/* 마음 — 체크인 흐름, 패턴, 2주 자가점검(PHQ-9·GAD-7), FRIDAY 마음 대화와 작은 행동
 * 한 줄 메모와 문항별 답은 AI 에 보내지 않는다. 점수 공유는 보스가 동의해야 켜진다. */
import { esc, addDays, fmtMD, fmtFull, weekStart, DOW_KO, dow } from '../core.js';
import {
  TESTS, STEM, OPTIONS, SCALE_NOTE, HELP, KINDS, CRISIS_TEXT,
  checkDue, testsOf, lastTest, addTest, bandOf, safetyFlag, crisisIn, checkinsIn, trend, patterns, toneOf, lowStreak,
  actionsOf, readAction, addAction, mindChatPrompt, mindWeekPrompt, testReplyPrompt, CHECK_EVERY
} from '../mind.js';
import { aiReady, aiBlocker, fmtSpeech } from '../friday.js';
import { openChat, runReview } from './chat.js';
import { openCheckin } from './checkin.js';
import { openSheet, closeSheet, toast, confirmSheet } from '../ui.js';

export const helpHtml = (small) => `<ul class="help-list ${small ? 'sm' : ''}">${HELP.map((h) => `<li><a href="tel:${h.tel.replace(/-/g, '')}" class="help-tel">${esc(h.tel)}</a><span><b>${esc(h.name)}</b><small>${esc(h.note)}</small></span></li>`).join('')}</ul>`;

const TONE = {
  care: { tag: '천천히 가는 주간', text: '요즘 많이 버거워 보여요. 이번 주는 운동·식단 모두 기본 목표만 해도 충분합니다. 잠과 쉼을 먼저 챙겨요.' },
  gentle: { tag: '조금 지친 흐름', text: '기록을 보면 조금 지쳐 있어요. 목표는 그대로 두되, 오늘 하나만 해도 괜찮아요.' },
  normal: { tag: '안정적인 흐름', text: '꾸준히 기록하고 있어요. 마음도 근육처럼, 매일 조금씩이면 됩니다.' }
};

function bars(list, today) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const by = Object.fromEntries(list.map((c) => [c.date, c]));
  const row = (k, label, inv) => `<div class="mb-row"><span>${label}</span>${days.map((d) => {
    const c = by[d];
    if (!c) return '<i class="mb-none"></i>';
    const v = c[k], good = inv ? 6 - v : v;
    return `<i class="mb-v mb-${good <= 2 ? 'lo' : good >= 4 ? 'hi' : 'mid'}" style="height:${6 + v * 5}px" title="${fmtMD(d)} ${v}"></i>`;
  }).join('')}</div>`;
  return `<div class="mind-bars">${row('mood', '기분')}${row('energy', '에너지')}${row('stress', '스트레스', true)}
    <div class="mb-row mb-days"><span></span>${days.map((d) => `<b class="${d === today ? 'on' : ''}">${DOW_KO[dow(d)]}</b>`).join('')}</div></div>`;
}

export function render(ctx) {
  const { state, today, hour } = ctx;
  const ai = aiReady(state);
  const tone = toneOf(state, today);
  const flag = safetyFlag(state, today);
  const due = checkDue(state, today);
  const ci = state.days[today] && state.days[today].checkin;
  const list = checkinsIn(state, addDays(today, -13), today);
  const tr = trend(state, today);
  const pt = patterns(state, today);

  /* ⓪ 안전 */
  const safety = flag ? (flag.acked
    ? `<section class="card soft-card"><div class="tiny sub">힘들 땐 언제든: 자살예방상담전화 <a href="tel:109">109</a> · 정신건강위기상담 <a href="tel:15770199">1577-0199</a> (24시간)</div></section>`
    : `<section class="card safety-card">
      <div class="fr-tag">FRIDAY · 안전 먼저</div>
      <p class="lead">${fmtMD(flag.date)} 자가점검에서 힘든 생각이 있었다고 답했어요. 보스, 지금은 안전한가요?</p>
      <p class="tiny sub">그런 생각이 드는 건 그만큼 지쳤다는 신호예요. 혼자 버티지 않아도 돼요. 아래 번호는 24시간, 익명으로도 이야기할 수 있어요.</p>
      ${helpHtml()}
      <div class="row gap mt-s"><button class="btn ghost sm grow" data-act="mi-safe">지금은 괜찮아요</button><button class="btn primary sm grow" data-act="mi-talk">FRIDAY와 이야기</button></div>
    </section>`) : '';

  /* ① 오늘 마음 */
  const todayCard = `<section class="card fr-card">
    <div class="row between"><h2 class="sec">오늘 마음</h2><span class="lvl lvl-${tone === 'care' ? 'hard' : tone === 'gentle' ? 'tight' : 'ok'}">${TONE[tone].tag}</span></div>
    <p class="tiny sub">${esc(TONE[tone].text)}</p>
    ${ci ? `<div class="mind-today"><span>기분 <b>${ci.mood}</b></span><span>에너지 <b>${ci.energy}</b></span><span>스트레스 <b>${ci.stress}</b></span><button class="link tiny" data-act="mi-checkin">고치기</button></div>`
      : `<button class="btn ghost block mt-s" data-act="mi-checkin">${hour >= 17 ? '오늘 체크인 (30초)' : '지금 기분 기록하기'}</button>`}
    <div class="row gap mt-s"><button class="btn primary sm grow" data-act="mi-talk">FRIDAY와 마음 이야기</button></div>
    ${!ai ? `<div class="tiny mute mt-s">${esc(aiBlocker(state))}</div>` : ''}
  </section>`;

  /* ② 작은 행동 */
  const acts = actionsOf(state, addDays(today, -3), addDays(today, 7));
  const actCard = acts.length ? `<section class="card">
    <h2 class="sec">FRIDAY와 정한 작은 행동</h2>
    <ul class="act-list">${acts.map((a) => `<li class="${a.done ? 'done' : a.date < today ? 'past' : ''}">
      <button class="act-chk" data-act="mi-act-done" data-v="${a.id}" aria-label="${a.done ? '안 함으로' : '했어요'}">${a.done ? '✓' : ''}</button>
      <div><b>${esc(a.text)}</b><small>${a.date === today ? '오늘' : fmtFull(a.date)} · ${a.min}분 · ${esc(KINDS[a.kind] || '')}${a.why ? ` — ${esc(a.why)}` : ''}</small></div>
      <button class="x" data-act="mi-act-del" data-v="${a.id}" aria-label="지우기">✕</button></li>`).join('')}</ul>
    <div class="tiny mute">못 했어도 괜찮아요. 다음 대화에서 더 작게 다시 정해요.</div>
  </section>` : '';

  /* ③ 2주 흐름 */
  const delta = (k, inv) => {
    if (tr.now[k] == null || tr.prev[k] == null) return '';
    const d = Math.round((tr.now[k] - tr.prev[k]) * 10) / 10;
    if (Math.abs(d) < 0.3) return '<small class="mute">비슷</small>';
    const good = inv ? d < 0 : d > 0;
    return `<small class="${good ? 'ok-t' : 'warn-t'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</small>`;
  };
  const flowCard = `<section class="card">
    <div class="row between"><h2 class="sec">2주 흐름</h2><span class="tiny mute">체크인 ${list.length}/14일</span></div>
    ${list.length ? `${bars(list, today)}
      <div class="mo-grid mt-s">
        <div><span>이번 7일 기분</span><b>${tr.now.mood ?? '–'} ${delta('mood')}</b></div>
        <div><span>에너지</span><b>${tr.now.energy ?? '–'} ${delta('energy')}</b></div>
        <div><span>스트레스</span><b>${tr.now.stress ?? '–'} ${delta('stress', true)}</b></div>
        <div><span>연속 낮은 기분</span><b>${lowStreak(state, today)}일</b></div>
      </div>` : '<p class="tiny sub">저녁 체크인을 하면 여기에 기분·에너지·스트레스 흐름이 쌓여요.</p>'}
  </section>`;

  /* ④ 패턴 */
  const patCard = `<section class="card">
    <h2 class="sec">FRIDAY가 찾은 패턴</h2>
    ${pt.items.length ? `<ul class="dots">${pt.items.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>
      <div class="tiny mute mt-s">최근 4주 체크인 ${pt.n}일 기준 · 함께 나타난 것일 뿐 원인이라는 뜻은 아니에요.</div>`
      : `<p class="tiny sub">${pt.n < 6 ? `체크인이 ${6 - pt.n}일 더 쌓이면 운동·수면·근무와 기분의 관계를 찾아 드려요.` : '아직 뚜렷한 패턴은 없어요. 기록이 쌓일수록 정확해져요.'}</p>`}
  </section>`;

  /* ⑤ 자가점검 */
  const pl = testsOf(state, 'phq9'), gl = testsOf(state, 'gad7');
  const hist = (l, k) => l.length ? `<div class="test-hist">${l.slice(-6).map((t) => { const b = bandOf(k, t.score); return `<span class="th lvl-b-${b.level}"><b>${t.score}</b><small>${fmtMD(t.date)}</small></span>`; }).join('')}</div>` : '<div class="tiny mute">아직 없음</div>';
  const lastP = lastTest(state, 'phq9'), lastG = lastTest(state, 'gad7');
  const high = (lastP && lastP.score >= 10) || (lastG && lastG.score >= 10);
  const testCard = `<section class="card ${due.due ? 'accent-card' : ''}">
    <div class="row between"><h2 class="sec">2주 자가점검</h2>${due.due ? '<span class="badge">할 때예요</span>' : `<span class="tiny mute">다음 ${fmtMD(due.next)}</span>`}</div>
    <p class="tiny sub">${due.due ? esc(due.why) + ' ' : ''}지난 2주를 돌아보는 짧은 설문이에요 (각 1~2분). 진단이 아니라 흐름을 보는 도구예요.</p>
    <div class="test-row"><div><b>PHQ-9</b> <span class="tiny mute">우울 · 0–27</span>${lastP ? ` <span class="tiny">${esc(bandOf('phq9', lastP.score).band)}</span>` : ''}</div>${hist(pl, 'phq9')}</div>
    <div class="test-row"><div><b>GAD-7</b> <span class="tiny mute">불안 · 0–21</span>${lastG ? ` <span class="tiny">${esc(bandOf('gad7', lastG.score).band)}</span>` : ''}</div>${hist(gl, 'gad7')}</div>
    ${high ? '<div class="note warn">최근 점수가 10점 이상이에요. 혼자 정리하기보다 학교 학생상담센터나 지역 정신건강복지센터(1577-0199)와 한 번 이야기해 보는 걸 권해요. 상담은 약한 게 아니라 관리예요.</div>' : ''}
    <div class="row gap mt-s"><button class="btn ${due.due ? 'primary' : 'ghost'} sm grow" data-act="mi-test" data-v="phq9">PHQ-9 하기</button><button class="btn ghost sm grow" data-act="mi-test" data-v="gad7">GAD-7 하기</button></div>
  </section>`;

  /* ⑥ 이번 주 돌아보기 */
  const ws = weekStart(today), wKey = `mind:${ws}`, wc = state.aiCache[wKey];
  const busy = ctx.reviewBusy && ctx.reviewBusy[wKey];
  const weekCard = `<section class="card fr-card">
    <div class="row between"><h2 class="sec">이번 주 마음 돌아보기</h2>${wc ? `<span class="tiny mute">${fmtMD(wc.at.slice(0, 10))}</span>` : ''}</div>
    ${busy ? '<div class="tiny sub">FRIDAY가 한 주를 돌아보는 중…</div>' : wc ? `<div class="fr-text">${fmtSpeech(wc.text, esc)}</div>` : '<p class="tiny sub">체크인 흐름과 패턴을 보고 이번 주를 세 줄로 정리하고, 다음 주에 해 볼 작은 것 하나를 골라 드려요.</p>'}
    <button class="btn ghost sm block mt-s" data-act="mi-week" ${busy ? 'disabled' : ''}>${wc ? '다시 돌아보기' : '돌아보기'}</button>
  </section>`;

  /* ⑦ 공유 설정 */
  const share = state.settings.mindAI;
  const shareCard = `<section class="card">
    <h2 class="sec">FRIDAY에게 보내는 것</h2>
    <label class="check"><input type="checkbox" data-act-change="mi-share" ${share === true ? 'checked' : ''}> 마음 점수 요약을 FRIDAY와 공유</label>
    <div class="tiny sub mt-s">보내는 것: 기분·에너지·스트레스 점수와 평균, 패턴, 자가점검 총점과 구간, 운동·수면·근무 여부.<br>보내지 않는 것: 한 줄 메모(일기), 자가점검 문항별 답.<br>무료 Gemini 는 Google 약관상 보낸 내용이 서비스 개선에 쓰이거나 사람이 검토할 수 있어요.</div>
    <div class="tiny mute mt-s">${esc(SCALE_NOTE)}</div>
  </section>`;

  return `${safety}${todayCard}${actCard}${due.due ? testCard : ''}${flowCard}${patCard}${weekCard}${due.due ? '' : testCard}${shareCard}`;
}

/* 처음 마음 대화를 열 때 — 점수 공유 동의 */
function askShare(ctx, then) {
  if (ctx.state.settings.mindAI === true || ctx.state.settings.mindAI === false) return then();
  openSheet(`<h3 class="sheet-title">마음 대화를 시작하기 전에</h3>
    <p class="sub">FRIDAY가 보스의 흐름을 보고 이야기하려면 마음 점수 요약을 AI(Gemini)로 보내야 해요.</p>
    <div class="note">지금은 <b>무료 Gemini</b>를 써요. Google 약관상 무료 등급으로 보낸 내용은 Google 서비스 개선에 쓰일 수 있고 사람이 검토할 수도 있어요. 그래서 공유는 기본으로 꺼져 있어요.</div>
    <ul class="dots"><li>보내는 것: 체크인 점수(기분·에너지·스트레스), 패턴, 자가점검 총점</li><li>보내지 않는 것: 한 줄 메모, 문항별 답</li></ul>
    <p class="tiny mute">「마음」 탭 아래에서 언제든 바꿀 수 있어요. 공유하지 않아도 대화는 할 수 있어요.</p>
    <div class="row gap mt"><button class="btn ghost grow" id="sh-no">대화만</button><button class="btn primary grow" id="sh-yes">공유하고 시작</button></div>`, {
    onMount: (el) => {
      const pick = (v) => { ctx.state.settings.mindAI = v; ctx.save(); closeSheet(true); setTimeout(then, 50); };
      el.querySelector('#sh-yes').onclick = () => pick(true);
      el.querySelector('#sh-no').onclick = () => pick(false);
    }
  });
}

export function openMindTalk(ctx) {
  const { state } = ctx;
  askShare(ctx, () => openChat(ctx, {
    topic: 'mind',
    title: '마음 이야기',
    sub: '판단하지 않아요. 같이 정리하고, 아주 작은 행동 하나를 정해요.',
    chips: ['오늘 좀 지쳤어', '걱정이 많아', '잠을 잘 못 자', '의욕이 없어', '좋은 일이 있었어'],
    privacy: state.settings.mindAI === true ? '대화와 마음 점수 요약이 AI(Gemini, 무료 등급)로 보내져요. 메모와 문항별 답은 보내지 않아요.' : '대화 내용만 AI(Gemini, 무료 등급)로 보내져요. 점수는 공유하지 않아요.',
    guard: (t) => (crisisIn(t) ? CRISIS_TEXT : ''),
    safetyHtml: () => helpHtml(true),
    prompt: (hist, user) => mindChatPrompt(state, ctx.today, hist, user),
    read: (json) => readAction(json, ctx.today),
    card: (a) => `<div class="pp"><div class="row between"><b>${esc(a.text)}</b><span class="tiny mute">${a.date === ctx.today ? '오늘' : fmtFull(a.date)} · ${a.min}분</span></div>
      ${a.why ? `<div class="tiny sub">${esc(a.why)}</div>` : ''}<div class="tiny mute">${esc(KINDS[a.kind] || '')}</div></div>`,
    apply: (a) => { addAction(state, a); toast('작은 행동을 정했어요. 「오늘」과 「마음」에 보여요.'); return true; }
  }));
}

function openTest(ctx, kind) {
  const t = TESTS[kind];
  const ans = Array(t.items.length).fill(null);
  const draw = (el) => {
    el.querySelector('#tq-list').innerHTML = t.items.map((q, i) => `<li class="tq">
      <div class="tq-q"><span>${i + 1}</span>${esc(q)}</div>
      <div class="tq-opts">${OPTIONS.map(([v, l]) => `<button class="chip sm ${ans[i] === v ? 'on' : ''}" data-q="${i}" data-a="${v}">${esc(l)}</button>`).join('')}</div></li>`).join('');
    const n = ans.filter((x) => x != null).length;
    el.querySelector('#tq-save').disabled = n < t.items.length;
    el.querySelector('#tq-save').textContent = n < t.items.length ? `${n}/${t.items.length} 답했어요` : '결과 보기';
  };
  openSheet(`<div class="fr-tag">${t.name} · ${t.what}</div><h3 class="sheet-title">${esc(STEM)}</h3>
    <div class="tiny mute">${esc(SCALE_NOTE)}</div>
    <ol class="tq-list" id="tq-list"></ol>
    <button class="btn primary block mt" id="tq-save" disabled>결과 보기</button>`, {
    tall: true,
    onMount: (el) => {
      draw(el);
      el.querySelector('#tq-list').addEventListener('click', (e) => {
        const b = e.target.closest('[data-q]'); if (!b) return;
        ans[+b.dataset.q] = +b.dataset.a; draw(el);
        const next = el.querySelectorAll('.tq')[+b.dataset.q + 1];
        if (next && ans[+b.dataset.q + 1] == null) next.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      el.querySelector('#tq-save').onclick = () => {
        const r = addTest(ctx.state, kind, ans, ctx.today);
        if (!r) return;
        ctx.save(); closeSheet(true); ctx.render();
        setTimeout(() => showResult(ctx, kind, r), 60);
      };
    }
  });
}

function showResult(ctx, kind, r) {
  const t = TESTS[kind];
  const prev = testsOf(ctx.state, kind).slice(-2, -1)[0];
  const key = `mindtest:${r.rec.id}`;
  const ai = aiReady(ctx.state) && ctx.state.settings.mindAI === true;
  const body = () => {
    const c = ctx.state.aiCache[key];
    return `<div class="fr-tag">${t.name} 결과</div>
    <div class="big-num">${r.score}<small>/ ${t.max} · ${esc(r.band)}</small></div>
    ${prev ? `<div class="tiny sub">지난번 ${fmtMD(prev.date)} ${prev.score}점 → 이번 ${r.score}점</div>` : ''}
    ${r.safety ? `<div class="safety-box"><b>힘든 생각이 있었다고 답했어요.</b><p>말해 줘서 고마워요. 그런 생각이 든다면 지금 바로 사람과 이야기해 주세요. 24시간, 익명으로도 돼요.</p>${helpHtml(true)}</div>` : ''}
    ${r.score >= 10 ? '<div class="note warn">10점 이상이에요. 학교 학생상담센터나 지역 정신건강복지센터(1577-0199)와 이야기해 보는 걸 권해요. 무료로 받을 수 있는 곳이 많아요.</div>' : ''}
    <div class="fr-text mt-s">${c ? fmtSpeech(c.text, esc) : ai ? '<p class="tiny sub">FRIDAY가 결과를 보는 중…</p>' : '<p class="tiny sub">이 점수는 진단이 아니라 지난 2주의 흐름이에요. 2주 뒤에 다시 보면 방향이 보여요.</p>'}</div>
    <div class="tiny mute mt-s">점수 구간: 0–4 거의 없음 · 5–9 가벼운 · 10–14 중간 · ${kind === 'phq9' ? '15–19 다소 높은 · 20–27 높은' : '15–21 높은'}</div>
    <div class="row gap mt"><button class="btn ghost grow" data-act="sheet-close">닫기</button><button class="btn primary grow" id="rs-talk">FRIDAY와 이야기</button></div>`;
  };
  openSheet(body(), {
    onMount: (el) => {
      const bind = () => { const b = el.querySelector('#rs-talk'); if (b) b.onclick = () => { closeSheet(true); setTimeout(() => openMindTalk(ctx), 60); }; };
      bind();
      if (ai) runReview(ctx, key, '', testReplyPrompt(ctx.state, ctx.today, kind, r.score), () => { if (el.isConnected) { el.innerHTML = body(); bind(); } });
    }
  });
}

export const actions = {
  'mi-talk': (ctx) => openMindTalk(ctx),
  'mi-checkin': (ctx) => openCheckin(ctx),
  'mi-test': (ctx, el) => openTest(ctx, el.dataset.v),
  'mi-safe': (ctx) => { ctx.state.settings.mindSafeAck = ctx.today; ctx.save(); ctx.render(); toast('다행이에요. 번호는 계속 아래에 둘게요.'); },
  'mi-week': (ctx) => {
    if (ctx.state.settings.mindAI !== true) { askShare(ctx, () => { if (ctx.state.settings.mindAI) actions['mi-week'](ctx); else toast('돌아보기는 점수 공유가 켜져 있어야 해요.'); }); return; }
    const ws = weekStart(ctx.today);
    runReview(ctx, `mind:${ws}`, '', mindWeekPrompt(ctx.state, ctx.today), () => { if (ctx.tab === 'mind') ctx.render(); });
  },
  'mi-act-done': (ctx, el) => {
    const a = (ctx.state.mindActions || []).find((x) => x.id === el.dataset.v); if (!a) return;
    a.done = !a.done; a.doneAt = a.done ? new Date().toISOString() : null;
    ctx.save(); ctx.render(); if (a.done) toast('했어요. 작아도 한 건 한 거예요.');
  },
  'mi-act-del': (ctx, el) => confirmSheet('이 행동을 지울까요?', '', '지우기', () => { ctx.state.mindActions = (ctx.state.mindActions || []).filter((x) => x.id !== el.dataset.v); ctx.save(); ctx.render(); }),
  'mi-share': (ctx, el) => { ctx.state.settings.mindAI = !!el.checked; ctx.save(); toast(el.checked ? '점수 요약을 공유해요' : '점수는 공유하지 않아요'); ctx.render(); }
};
