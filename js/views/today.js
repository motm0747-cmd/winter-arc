/* 오늘 — 모닝 리포트, 오늘의 세 가지, 놓친 날 다시 맞추기, 오늘의 문장 */
import { esc, addDays, weekStart, fmtFull, day as dayOf } from '../core.js';
import { arcInfo, ARC } from '../arc.js';
import { SPLITS, workoutOn, workoutDone, proteinOf } from '../health.js';
import { missedDays, recoveryOptions, applyRecovery, REASONS, makeMinimal, pendingReview, isTrain, proteinTarget, checkedIn } from '../plan.js';
import { morningReport, recoveryIntro, RECOVERY_LINES } from '../coach.js';
import { quoteFor } from '../quotes.js';
import { openSheet, closeSheet, toast, confirmSheet } from '../ui.js';
import { openCheckin } from './checkin.js';
import { openReview } from './week.js';
import { safetyFlag, actionsOf, checkDue, toneOf, KINDS } from '../mind.js';
import { helpHtml } from './mind.js';

/* 최근 사흘 기분이 계속 낮으면 */
function lowMoodStreak(state, today) {
  const ds = [addDays(today, -1), addDays(today, -2), addDays(today, -3)];
  return ds.every((d) => state.days[d] && state.days[d].checkin && state.days[d].checkin.mood <= 2);
}

export function render(ctx) {
  const { state, today, hour } = ctx;
  const info = arcInfo(today);
  const rep = morningReport(state, today, ctx.events.today, hour);
  const tRec = state.days[today] || {};
  const missed = missedDays(state, today);
  const review = pendingReview(state, today);
  const q = quoteFor(today);
  const wo = workoutOn(state, today);
  const p = proteinOf(tRec), pt = proteinTarget(state, today);
  const ch = rep.chain;

  const hero = info.status === 'before'
    ? `<div class="hero-k">시작까지</div><div class="hero-big">D-${info.dToStart}</div><div class="hero-sub">${+ARC.start.slice(5, 7)}월 ${+ARC.start.slice(8)}일(월) Winter Arc 시작 · ${info.total}일</div>`
    : info.status === 'after'
      ? `<div class="hero-k">Winter Arc</div><div class="hero-big">완주</div><div class="hero-sub">${info.total}일 동안 수고했어요, ${esc(state.profile.name)}</div>`
      : `<div class="hero-k">${esc(rep.phase.name)}</div><div class="hero-big">D-${info.dLeft}</div><div class="hero-sub">${info.dayN}일차 / ${info.total}일 · ${esc(rep.status.split(' · ')[1] || '')}</div>`;

  /* 놓친 날 — 가장 먼저 */
  let recovery = '';
  if (missed.length) {
    const info2 = recoveryOptions(state, today, null);
    recovery = `<section class="card recover" id="recover">
      <div class="fr-tag">FRIDAY · 다시 맞추기</div>
      <p class="lead">${esc(recoveryIntro(missed, info2.twoInRow))}</p>
      <div class="tiny sub">${missed.map((d) => `${fmtFull(d)} ${SPLITS[state.weeks[weekStart(today)].plan[d]]?.name || ''}`).map(esc).join(' · ')}</div>
      <div class="chips mt" role="group" aria-label="이유">${REASONS.map((r) => `<button class="chip" data-act="rc-reason" data-v="${r.id}">${r.emoji} ${esc(r.label)}</button>`).join('')}</div>
      <div class="row mt-s"><button class="link" data-act="rc-did" data-v="${missed[missed.length - 1]}">사실 했어요 — 기록 추가</button></div>
    </section>`;
  }

  const reviewCard = review && !missed.length ? `<section class="card accent-card">
      <div class="fr-tag">FRIDAY · 주간 회고</div>
      <p class="lead">지난주를 2분만 돌아볼까요? 다음 주 목표를 실적에 맞춰 정해요.</p>
      <button class="btn primary mt" data-act="open-review" data-v="${review}">지난주 회고하기</button></section>` : '';

  const mood = lowMoodStreak(state, today) ? `<section class="card soft-card">
      <div class="fr-tag">FRIDAY</div>
      <p class="lead">요 며칠 기분 점수가 계속 낮았어요. 이번 주는 목표를 조금 내려놓아도 괜찮습니다.</p>
      <ul class="dots"><li>잠을 먼저 챙겨요 — 다른 건 그다음이에요</li><li>햇빛 보며 20분 걷기</li><li>믿는 사람에게 짧게라도 이야기하기</li></ul>
      <div class="tiny sub mt-s">힘든 상태가 2주 넘게 이어지면 전문가와 이야기해 보는 것도 좋은 선택이에요. 지금 바로 이야기가 필요하면 자살예방상담전화 109, 정신건강위기상담 1577-0199 (24시간).</div>
      <button class="btn ghost sm block mt-s" data-act="mi-talk">FRIDAY와 마음 이야기</button>
    </section>` : '';
  /* 마음 — 안전 카드(최우선), 오늘의 작은 행동, 자가점검 알림 */
  const flag = safetyFlag(state, today);
  const safe = flag && !flag.acked ? `<section class="card safety-card"><div class="fr-tag">FRIDAY · 안전 먼저</div>
      <p class="lead">보스, 지금은 안전한가요? 힘든 생각이 들면 혼자 버티지 말고 바로 연락해 주세요.</p>${helpHtml(true)}
      <div class="row gap mt-s"><button class="btn ghost sm grow" data-act="mi-safe">지금은 괜찮아요</button><button class="btn primary sm grow" data-act="mi-talk">FRIDAY와 이야기</button></div></section>` : '';
  const acts = actionsOf(state, today, today);
  const actCard = acts.length ? `<section class="card"><div class="fr-tag">FRIDAY와 정한 작은 행동</div>
      <ul class="act-list">${acts.map((a) => `<li class="${a.done ? 'done' : ''}"><button class="act-chk" data-act="mi-act-done" data-v="${a.id}" aria-label="${a.done ? '안 함으로' : '했어요'}">${a.done ? '✓' : ''}</button><div><b>${esc(a.text)}</b><small>${a.min}분 · ${esc(KINDS[a.kind] || '')}</small></div></li>`).join('')}</ul></section>` : '';
  const due = checkDue(state, today);
  const testNudge = due.due && info.status === 'active' && hour >= 12 && !mood ? `<section class="card soft-card row between"><div><div class="fr-tag">FRIDAY · 마음</div><div class="tiny sub">2주 자가점검 할 때예요 · 2분</div></div><button class="btn ghost sm" data-act="tab" data-v="mind">마음 탭</button></section>` : '';

  const sleepAsk = tRec.sleep == null && hour < 15 ? `<div class="sleep-ask"><span>어젯밤 수면</span>${[5, 6, 7, 8, 9].map((h) => `<button class="chip sm" data-act="sleep" data-v="${h}">${h === 9 ? '9+' : h}시간</button>`).join('')}</div>` : '';

  const body = ctx.ai.text || rep.line;
  const brief = `<section class="card friday">
    <div class="row between"><div class="fr-tag">FRIDAY · 모닝 리포트</div>${ctx.ai.text ? '<span class="tiny mute">AI</span>' : ''}</div>
    <p class="greet">${esc(rep.greeting)}</p>
    <p class="lead">${esc(body)}</p>
    ${sleepAsk}
    <details class="brief"><summary>전체 브리핑</summary>
      ${rep.sections.map((s) => `<div class="b-sec"><div class="b-t">${esc(s.title)}</div>${s.lines.map((l) => `<div class="b-l">${esc(l)}</div>`).join('')}</div>`).join('')}
    </details>
  </section>`;

  const wDone = workoutDone(wo);
  const plan = rep.plan;
  const items = [
    {
      done: wDone, act: 'go-train',
      t: (tRec.hard || plan === 'full') && !wDone ? '최소 버전 20분 (3종목 × 2세트)' : isTrain(plan) ? `${SPLITS[plan].name}` : '휴식 · 가볍게 걷기',
      s: wDone ? (wo.minimal ? '최소 버전 완료' : `${wo.sets.length}세트 기록`) : isTrain(plan) ? '운동 기록하러 가기' : '쉬는 것도 계획이에요'
    },
    { done: p >= pt * 0.9, act: 'go-food', t: `단백질 ${p} / ${pt}g`, s: p >= pt * 0.9 ? '목표 달성' : `${Math.max(0, pt - p)}g 남음` },
    { done: checkedIn(state, today), act: 'checkin', t: '저녁 체크인', s: checkedIn(state, today) ? '완료' : hour >= 18 ? '지금 30초면 돼요' : '자기 전에' }
  ];
  const focus = `<section class="card">
    <div class="row between"><h2 class="sec">오늘의 세 가지</h2><span class="chain${ch.atRisk ? ' risk' : ''}">${ch.days ? `이어진 날 ${ch.days}일` : '오늘 첫 기록'}</span></div>
    <ul class="todo">${items.map((it) => `<li class="${it.done ? 'done' : ''}" data-act="${it.act}"><i class="tick" aria-hidden="true"></i><div><b>${esc(it.t)}</b><span>${esc(it.s)}</span></div><em aria-hidden="true">›</em></li>`).join('')}</ul>
    ${!wDone && !tRec.hard && isTrain(plan) && info.status !== 'after' ? '<button class="btn ghost sm mt-s" data-act="hard">오늘 힘들어요 → 최소 버전으로</button>' : ''}
  </section>`;

  const quote = `<section class="card quote">
    <div class="q-mark" aria-hidden="true">“</div>
    <p class="q-t">${esc(q.t)}</p>
    ${q.o ? `<p class="q-o">${esc(q.o)}</p>` : ''}
    <p class="q-a">${esc(q.a)} · ${esc(q.s)}</p>
  </section>`;

  return `<section class="hero">
      <div class="snow" aria-hidden="true"></div>
      ${hero}
      ${info.status === 'active' ? `<div class="arcbar"><i style="width:${info.pct}%"></i></div>` : ''}
    </section>
    ${safe}${recovery}${reviewCard}${mood}${actCard}${brief}${focus}${testNudge}${quote}`;
}

/* 이유를 고르면 선택지를 보여준다 */
function openRecovery(ctx, reason) {
  const { state, today } = ctx;
  const missed = missedDays(state, today);
  const info = recoveryOptions(state, today, reason);
  openSheet(`<div class="fr-tag">FRIDAY</div>
    <p class="lead">${esc(RECOVERY_LINES[reason] || '')}</p>
    <p class="sub">이번 주 운동 ${info.done}회 완료 · 남은 날 ${info.cap}일 · 목표 기본 ${info.targets.base} / 도전 ${info.targets.stretch}회</p>
    <div class="opts">${info.options.filter((o) => o.feasible).map((o) => `
      <button class="opt${o.recommended ? ' rec' : ''}" data-choice="${o.id}">
        ${o.recommended ? '<span class="rec-tag">FRIDAY 추천</span>' : ''}
        <b>${esc(o.title)}</b><span>${esc(o.desc)}</span></button>`).join('')}</div>
    <p class="tiny sub mt">어떤 걸 골라도 '실패'로 기록되지 않아요. 조정 기록으로만 남습니다.</p>`, {
    onMount: (el) => el.querySelectorAll('[data-choice]').forEach((b) => {
      b.onclick = () => {
        applyRecovery(state, today, missed, reason, b.dataset.choice);
        ctx.save();
        closeSheet(true);
        toast(b.dataset.choice === 'lower' ? '이번 주 목표를 조정했어요. 다음 주에 다시 올리면 됩니다.'
          : b.dataset.choice === 'minimal' ? '오늘은 최소 버전 20분. 시작만 하면 성공이에요.'
            : '남은 날에 다시 배치했어요. 「이번 주」에서 확인할 수 있어요.');
        ctx.render();
      };
    })
  });
}

export const actions = {
  'rc-reason': (ctx, el) => openRecovery(ctx, el.dataset.v),
  'rc-did': (ctx, el) => { ctx.go('train', { date: el.dataset.v }); toast(`${fmtFull(el.dataset.v)} 운동을 기록하세요`); },
  'open-review': (ctx, el) => openReview(ctx, el.dataset.v),
  sleep: (ctx, el) => { dayOf(ctx.state, ctx.today).sleep = +el.dataset.v; ctx.save(); ctx.render(); },
  'go-train': (ctx) => ctx.go('train'),
  'go-food': (ctx) => ctx.go('food'),
  checkin: (ctx) => openCheckin(ctx),
  hard: (ctx) => confirmSheet('오늘은 최소 버전으로',
    '컨디션이 안 좋은 날은 <b>20분 · 3종목 × 2세트</b>만 해요. 그것도 운동 1회로 세고, 기록도 이어집니다. 이번 주 남은 일정은 FRIDAY가 다시 배치해요.',
    '최소 버전으로 바꾸기', () => { makeMinimal(ctx.state, ctx.today); ctx.save(); ctx.render(); toast('좋아요. 오늘은 시작만 하면 성공입니다.'); })
};
