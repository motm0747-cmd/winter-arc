/* 나 — 프로필, 인바디, 계정·동기화, 캘린더, 단백질 블록, 데이터 */
import { esc, uid, num, today as todayOf, fmtFull, isYmd, normalize, KEY, weekStart, DOW_KO } from '../core.js';
import { ROLES, MAX_CALENDARS, calendarsOf, cleanCalendar, guessRole } from '../calendars.js';
import { ensureWeek, planWeek, weeklyOf } from '../plan.js';
import { openWeekly } from './routine.js';
import { ARC } from '../arc.js';
import { SPLITS, fatGoal, latestBody, targets, DEFAULT_FOODS, foodsOf } from '../health.js';
import { phaseOf } from '../arc.js';
import { openSheet, closeSheet, toast, confirmSheet, val, fmtN } from '../ui.js';
import { feedbackList, feedbackText, clearFeedback } from '../feedback.js';
import { VERSION } from '../version.js';
import { pushOf, buildPushPlan } from '../push.js';

/* 링크는 앞부분만 보여 준다 (화면 캡처로 새지 않게) */
const maskUrl = (u) => { try { const x = new URL(String(u).replace(/^webcal/i, 'https')); return `${x.host}/…${x.pathname.slice(-4)}`; } catch (e) { return '링크'; } };
const SPLIT_ORDER = ['chest', 'back', 'legs'];
const S = () => globalThis.Sync;

function syncBlock(ctx) {
  const sy = S();
  if (!sy || !sy.configured || !sy.configured()) return '<p class="sub">동기화 모듈을 불러오지 못했어요 (오프라인일 수 있어요). 기록은 이 기기에 안전하게 저장돼요.</p>';
  if (sy.signedIn()) {
    const st = { synced: '동기화됨', syncing: '동기화 중…', connecting: '연결 중…', error: '오류', conflict: '병합함', signedout: '로그아웃됨', off: '꺼짐' }[sy.status] || sy.status;
    return `<div class="row between"><span>${esc(sy.email())}</span><span class="badge">${esc(st)}</span></div>
      ${sy.lastError ? `<div class="note warn">${esc(sy.lastError)}</div>` : ''}
      <div class="tiny sub">FRIDAY Flow와 같은 계정이에요. 아이폰·PC 어디서 열어도 같은 기록이 보여요.</div>
      <div class="row gap mt-s"><button class="btn ghost sm" data-act="m-syncnow">지금 동기화</button><button class="btn ghost sm" data-act="m-signout">로그아웃</button></div>`;
  }
  return `<p class="tiny sub">FRIDAY Flow에서 쓰는 이메일·비밀번호로 로그인하면 기기 간 자동 동기화와 AI 브리핑·캘린더가 켜져요. 로그인하지 않아도 앱은 그대로 동작합니다.</p>
    <input id="m-email" type="email" autocomplete="email" placeholder="이메일">
    <input id="m-pw" type="password" autocomplete="current-password" placeholder="비밀번호" class="mt-s">
    <div class="row gap mt-s"><button class="btn primary grow" data-act="m-signin">로그인</button><button class="btn ghost" data-act="m-signup">회원가입</button></div>
    ${sy.lastError ? `<div class="note warn mt-s">${esc(sy.lastError)}</div>` : ''}`;
}

export function render(ctx) {
  const { state } = ctx;
  const p = state.profile;
  const body = latestBody(state);
  const fg = fatGoal(state);
  const t = targets(state, phaseOf(ctx.today));
  const ib = [...state.inbody].sort((a, b) => (a.date < b.date ? 1 : -1));
  const first = ib[ib.length - 1];

  const profile = `<section class="card">
    <h2 class="sec">프로필</h2>
    <div class="grid2">
      <label>호칭<input id="p-name" maxlength="10" value="${esc(p.name)}"></label>
      <label>출생 연도<input id="p-by" type="number" inputmode="numeric" min="1950" max="2015" value="${esc(p.birthYear ?? '')}"></label>
      <label>키 (cm)<input id="p-h" type="number" inputmode="decimal" min="120" max="230" value="${esc(p.heightCm ?? '')}"></label>
      <label>성별<select id="p-sex"><option value="M" ${p.sex === 'M' ? 'selected' : ''}>남</option><option value="F" ${p.sex === 'F' ? 'selected' : ''}>여</option></select></label>
      ${weeklyOf(state) ? `<label>주 운동 횟수<input value="${p.weeklySessions}회 (요일 고정)" disabled></label>` : `<label>주 운동 횟수<select id="p-ws">${[3, 4, 5, 6].map((n) => `<option ${p.weeklySessions === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`}
      <label>남은 PT 회차<input id="p-pt" type="number" inputmode="numeric" min="0" max="100" value="${esc(p.ptLeft ?? 0)}"></label>
      <label class="span2">단백질 목표 (g, 비우면 체중×2.0)<input id="p-prot" type="number" inputmode="numeric" min="40" max="300" value="${esc(p.proteinTarget ?? '')}" placeholder="${t ? t.protein : ''}"></label>
    </div>
    ${weeklyOf(state) ? `<div class="lbl">요일별 루틴</div>
    <div class="row between"><span class="tiny sub">${weeklyOf(state).map((x, i) => `${DOW_KO[i]} ${x === 'rest' ? '휴식' : SPLITS[x].short}`).join(' · ')}</span><button class="link" data-act="m-weekly">바꾸기</button></div>` : `<div class="lbl">분할 순서</div>
    <div class="split-order">${p.split.map((s, i) => `<select data-split-i="${i}">${SPLIT_ORDER.map((o) => `<option value="${o}" ${o === s ? 'selected' : ''}>${esc(SPLITS[o].short)}</option>`).join('')}</select>`).join('')}</div>
    <button class="link mt-s" data-act="m-weekly">요일별로 직접 정하기</button>`}
    <button class="btn primary block mt" data-act="m-profile">프로필 저장</button>
    ${t ? `<div class="tiny sub mt-s">기초대사량 약 ${fmtN(t.bmr)}kcal · 유지 칼로리 약 ${fmtN(t.maint)}kcal (활동계수 1.55, Mifflin–St Jeor 추정)</div>` : ''}
  </section>`;

  const inbody = `<section class="card">
    <div class="row between"><h2 class="sec">인바디</h2><button class="link" data-act="m-inbody">+ 기록</button></div>
    ${ib.length ? `<ul class="hist">${ib.map((x) => `<li><div><b>${esc(fmtFull(x.date))}</b></div>
      <span class="tiny sub">체중 ${fmtN(x.weight, 1)}kg · 골격근 ${fmtN(x.smm, 1)}kg · 체지방 ${fmtN(x.fatPct, 1)}%</span>
      <button class="x" data-act="m-ib-rm" data-v="${x.id}" aria-label="지우기">✕</button></li>`).join('')}</ul>` : '<p class="sub">2주에 한 번, 같은 조건(아침 공복)에서 재면 추세가 정확해요.</p>'}
    ${fg ? `<div class="note">제지방 ${fg.ffm}kg 유지 기준 — 체지방 12% 체중 약 ${fg.goalWeight}kg. 3월 1일 목표는 14~15%, 12%는 4~5월이 현실적이에요.</div>` : ''}
    ${first && ib.length > 1 ? `<div class="tiny sub">처음 대비: 골격근 ${fmtN(num(ib[0].smm) - num(first.smm), 1)}kg · 체지방 ${fmtN(num(ib[0].fatPct) - num(first.fatPct), 1)}%p</div>` : ''}
    <div class="tiny mute">인바디(전기저항 방식)는 잴 때마다 몇 %p씩 차이가 나요. 한 번보다 추세를 봅니다.</div>
  </section>`;

  const cals = calendarsOf(state.settings);
  const cal = `<section class="card">
    <div class="row between"><h2 class="sec">캘린더 연결</h2><span class="tiny mute">${cals.length}/${MAX_CALENDARS}</span></div>
    ${cals.length ? `<ul class="cal-list">${cals.map((c) => {
      const st = ctx.calendarStatus ? ctx.calendarStatus(c.id) : { text: '' };
      return `<li>
        <div class="row between"><b>${esc(c.name)}</b><button class="x" data-act="m-cal-rm" data-v="${c.id}" aria-label="${esc(c.name)} 연결 해제">✕</button></div>
        <select data-act-change="m-cal-role" data-v="${c.id}" aria-label="역할">${Object.entries(ROLES).map(([k, r]) => `<option value="${k}" ${k === c.role ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
        <div class="tiny ${st.bad ? 'warn-t' : 'mute'}">${esc(st.text || maskUrl(c.url))}</div>
      </li>`;
    }).join('')}</ul>
    <button class="btn ghost sm mt-s" data-act="m-cal-refresh">지금 다시 불러오기</button>` : '<p class="tiny sub">아직 연결된 캘린더가 없어요.</p>'}
    ${cals.length < MAX_CALENDARS ? `<details class="mt" ${cals.length ? '' : 'open'}><summary class="link">+ 캘린더 추가</summary>
      <p class="tiny sub mt-s">아이폰 캘린더 앱 → 하단 「캘린더」 → 연결할 캘린더의 ⓘ → 「공개 캘린더」 켜기 → 「링크 공유」 → 복사. 캘린더마다 링크가 따로 있어요. 링크를 아는 사람은 일정을 볼 수 있으니 다른 곳에는 공유하지 마세요.</p>
      <label class="lbl" for="m-cal-name">이름</label>
      <input id="m-cal-name" maxlength="20" placeholder="예: 아르바이트">
      <label class="lbl" for="m-cal-url">공개 링크</label>
      <input id="m-cal-url" type="url" inputmode="url" placeholder="webcal://p00-caldav.icloud.com/published/2/…">
      <label class="lbl" for="m-cal-role">역할</label>
      <select id="m-cal-role"><option value="">이름 보고 자동으로</option>${Object.entries(ROLES).map(([k, r]) => `<option value="${k}">${esc(r.name)}</option>`).join('')}</select>
      <button class="btn primary block mt-s" data-act="m-cal-add">추가하고 불러오기</button>
    </details>` : ''}
    <div class="tiny mute mt-s">「알바」 역할 캘린더의 일정은 모두 근무로, 「단어로 알아보기」는 제목에 아래 단어가 있을 때만 근무·과외로 봐요. 근무는 「이번 주」에 자동으로 들어가고 운동 날을 정할 때 쓰여요. AI에는 일정 제목 없이 시간과 캘린더 이름만 보내요.</div>
    <label class="lbl" for="m-words">근무로 알아볼 단어 <span class="tiny mute">쉼표로 구분</span></label>
    <input id="m-words" value="${esc(state.settings.shiftWords.join(', '))}">
    <label class="lbl" for="m-twords">과외로 알아볼 단어</label>
    <input id="m-twords" value="${esc(state.settings.tutorWords.join(', '))}">
    <button class="btn ghost sm mt-s" data-act="m-words">단어 저장</button>
  </section>`;

  const acct = `<section class="card"><h2 class="sec">계정 · 동기화</h2>${syncBlock(ctx)}
  </section>`;
  const fb = feedbackList();
  const fridayCard = `<section class="card"><h2 class="sec">FRIDAY · AI</h2>
    <label class="check"><input type="checkbox" data-act="m-ai" ${state.settings.ai ? 'checked' : ''}> FRIDAY AI 기능 켜기 (대화·검토·브리핑 · 로그인 필요)</label>
    <div class="note mt-s">지금은 <b>무료 Gemini</b>를 써요. Google 약관상 무료 등급으로 보낸 내용은 Google 서비스 개선에 쓰일 수 있고, 사람이 검토할 수도 있어요.
      <ul class="dots tiny"><li>보내지 않는 것: 체크인 한 줄 메모, 자가점검 문항별 답, 캘린더 일정 제목, 가계부 메모</li>
      <li>마음 점수는 「마음」에서 공유를 켰을 때만 요약으로 보내요</li>
      <li>대화에 실명·학번·연락처 같은 개인정보는 적지 마세요</li></ul></div>
    <h3 class="sec2 mt">이상한 답 모음 <span class="tiny mute">${fb.length}개 · 이 기기에만</span></h3>
    <p class="tiny sub">대화에서 「이상해요」를 누른 답과, 제안 형식이 깨진 답이 자동으로 모여요. 복사해서 개발 대화에 붙여 주면 FRIDAY를 다듬을게요.</p>
    <div class="row gap mt-s"><button class="btn ghost sm grow" data-act="m-fb-copy" ${fb.length ? '' : 'disabled'}>복사</button><button class="btn ghost sm" data-act="m-fb-clear" ${fb.length ? '' : 'disabled'}>비우기</button></div>
  </section>`;

  const foods = foodsOf(state);
  const foodsCard = `<section class="card"><h2 class="sec">단백질 블록</h2>
    <p class="tiny sub">집에 있는 제품 라벨대로 고쳐 두면 FRIDAY의 계산과 조언이 정확해져요.</p>
    <ul class="foods-edit">${foods.map((f, i) => `<li><input data-fn="${i}" value="${esc(f.name)}" maxlength="24" aria-label="이름"><input data-fp="${i}" type="number" inputmode="numeric" min="0" max="100" value="${esc(f.p)}" aria-label="단백질 g"><span>g</span><input data-fk="${i}" type="number" inputmode="numeric" min="0" max="3000" value="${esc(f.k ?? '')}" placeholder="kcal" aria-label="칼로리"><span>kcal</span></li>`).join('')}</ul>
    <div class="row gap mt-s"><button class="btn ghost sm" data-act="m-food-add">+ 추가</button><button class="btn primary sm grow" data-act="m-foods">저장</button><button class="btn ghost sm" data-act="m-foods-reset">기본값</button></div>
  </section>`;

  const data = `<section class="card"><h2 class="sec">데이터</h2>
    <div class="row gap wrap"><button class="btn ghost sm" data-act="m-export">백업 파일 받기</button>
    <label class="btn ghost sm file">백업에서 복원<input type="file" accept="application/json,.json" data-act-change="m-import" hidden></label>
    <button class="btn danger sm" data-act="m-reset">처음부터 다시</button></div>
    <div class="tiny mute mt-s">Winter Arc ${ARC.start} ~ ${ARC.end} · 아이폰은 Safari 공유 → 「홈 화면에 추가」로 설치해요.</div>
    <div class="row between mt-s"><span class="tiny mute">앱 버전 <b>${esc(VERSION)}</b></span><button class="link tiny" data-act="m-update">업데이트 확인</button></div>
  </section>`;

  const ps = pushOf(state), pst = ctx.pushStatus || {};
  const sy2 = globalThis.Sync;
  const times = (sel) => Array.from({ length: 36 }, (_, i) => { const m = 360 + i * 30; const t = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; return `<option ${t === sel ? 'selected' : ''}>${t}</option>`; }).join('');
  const standalone = sy2 && sy2.isStandalone ? sy2.isStandalone() : false;
  const pushCard = `<section class="card"><h2 class="sec">알림</h2>
    <p class="tiny sub">아침엔 오늘 할 일(운동·단백질·근무), 저녁엔 체크인 알림. 근무가 늦게 끝나는 날은 저녁 알림을 근무 끝 30분 뒤로 미뤄요. 이틀 넘게 기록이 없으면 "다시 시작" 알림을 보내요.</p>
    ${!standalone ? '<div class="note warn">아이폰은 Safari 공유 → 「홈 화면에 추가」로 설치한 앱에서만 알림을 받을 수 있어요 (iOS 16.4 이상).</div>' : ''}
    <div class="row between mt-s"><b>${ps.on ? (pst.subscribed === false ? '켜짐 · 이 기기는 아직 등록 안 됨' : '켜짐') : '꺼짐'}</b>
      <button class="btn ${ps.on ? 'ghost' : 'primary'} sm" data-act="m-push-toggle" ${pst.busy ? 'disabled' : ''}>${pst.busy ? '처리 중…' : ps.on ? '끄기' : '알림 켜기'}</button></div>
    <div class="grid2 mt-s">
      <label class="check"><input type="checkbox" data-act-change="m-push-opt" data-k="morningOn" ${ps.morningOn ? 'checked' : ''}> 아침 브리핑</label>
      <select data-act-change="m-push-opt" data-k="morning" aria-label="아침 알림 시각">${times(ps.morning)}</select>
      <label class="check"><input type="checkbox" data-act-change="m-push-opt" data-k="eveningOn" ${ps.eveningOn ? 'checked' : ''}> 저녁 체크인</label>
      <select data-act-change="m-push-opt" data-k="evening" aria-label="저녁 알림 시각">${times(ps.evening)}</select>
    </div>
    ${ps.on ? `<div class="row gap mt-s"><button class="btn ghost sm grow" data-act="m-push-test">테스트 알림</button><button class="btn ghost sm grow" data-act="m-push-check">알림 점검</button></div>` : ''}
    ${pst.msg ? `<div class="tiny ${pst.err ? 'warn-t' : 'sub'} mt-s">${esc(pst.msg)}</div>` : ''}
  </section>`;
  return profile + inbody + acct + fridayCard + pushCard + cal + foodsCard + data;
}

export function openInbody(ctx, after) {
  const last = latestBody(ctx.state);
  openSheet(`<h3 class="sheet-title">인바디 기록</h3>
    <div class="grid2">
      <label class="span2">측정일<input id="ib-d" type="date" value="${todayOf()}"></label>
      <label>체중 (kg)<input id="ib-w" type="number" inputmode="decimal" step="0.1" value="${esc(last.weight ?? '')}"></label>
      <label>골격근량 (kg)<input id="ib-m" type="number" inputmode="decimal" step="0.1" value="${esc(last.smm ?? '')}"></label>
      <label class="span2">체지방률 (%)<input id="ib-f" type="number" inputmode="decimal" step="0.1" value="${esc(last.fatPct ?? '')}"></label>
    </div>
    <button class="btn primary block mt" id="ib-save">저장</button>`, {
    onMount: (el) => {
      el.querySelector('#ib-save').onclick = () => {
        const date = val(el, '#ib-d'), weight = num(val(el, '#ib-w')), smm = num(val(el, '#ib-m')), fatPct = num(val(el, '#ib-f'));
        if (!isYmd(date)) { toast('측정일을 확인해 주세요'); return; }
        if (weight == null || weight < 30 || weight > 200) { toast('체중을 확인해 주세요'); return; }
        if (smm != null && (smm < 10 || smm > 80)) { toast('골격근량을 확인해 주세요'); return; }
        if (fatPct != null && (fatPct < 3 || fatPct > 60)) { toast('체지방률을 확인해 주세요'); return; }
        ctx.state.inbody = ctx.state.inbody.filter((x) => x.date !== date);
        ctx.state.inbody.push({ id: uid(), date, weight, smm, fatPct });
        ctx.save(); closeSheet(true); toast('인바디를 저장했어요. 목표 칼로리도 다시 계산했어요.');
        if (after) after(); else ctx.render();
      };
    }
  });
}

const words = (s) => s.split(/[,，]/).map((x) => x.trim()).filter(Boolean).slice(0, 12);

export const actions = {
  'm-push-toggle': async (ctx) => {
    const sy = globalThis.Sync, st = ctx.state;
    const ps = pushOf(st);
    ctx.pushStatus = { busy: true }; ctx.render();
    try {
      if (ps.on) {
        await sy.disablePush();
        st.settings.push = { ...ps, on: false }; ctx.pushStatus = { msg: '알림을 껐어요.' };
      } else {
        await sy.enablePush();
        st.settings.push = { ...ps, on: true };
        st.pushPlan = buildPushPlan(st, ctx.today);
        ctx.pushStatus = { msg: '알림을 켰어요. 「테스트 알림」으로 확인해 보세요.' };
      }
      ctx.save();
    } catch (e) { ctx.pushStatus = { err: true, msg: e.message || String(e) }; }
    ctx.render();
  },
  'm-push-opt': (ctx, el) => {
    const k = el.dataset.k, ps = pushOf(ctx.state);
    ctx.state.settings.push = { ...ps, [k]: el.type === 'checkbox' ? el.checked : el.value };
    ctx.save(); ctx.render();
  },
  'm-push-test': async (ctx) => {
    ctx.pushStatus = { msg: '보내는 중…' }; ctx.render();
    try {
      const r = await globalThis.Sync.callPush('test');
      ctx.pushStatus = r.ok ? { msg: `보냈어요 (${r.sent}/${r.tried}대). 몇 초 안에 와야 해요.` } : { err: true, msg: r.error || '보내지 못했어요' };
    } catch (e) { ctx.pushStatus = { err: true, msg: e.message || String(e) }; }
    ctx.render();
  },
  'm-push-check': async (ctx) => {
    const sy = globalThis.Sync, lines = [];
    const sub = await sy.pushSubscribed();
    lines.push(`권한 ${typeof Notification !== 'undefined' ? Notification.permission : '없음'}`, `이 기기 구독 ${sub ? '있음' : '없음'}`);
    try {
      const r = await sy.callPush('status');
      const same = r.vapidPublic && r.vapidPublic === (window.ARC_CONFIG || {}).vapidPublic;
      lines.push(`서버 키 ${r.vapidReady ? (same ? '정상' : '앱과 다른 키!') : '없음 — ' + (r.vapidError || '')}`, `등록 기기 ${r.devices}대`, `자동 발송 ${r.cronReady ? '준비됨' : 'ARC_CRON_SECRET 없음'}`);
      ctx.pushStatus = { subscribed: sub, err: !(r.vapidReady && same && r.devices && r.cronReady && sub), msg: lines.join(' · ') };
    } catch (e) { ctx.pushStatus = { subscribed: sub, err: true, msg: lines.concat(e.message || String(e)).join(' · ') }; }
    ctx.render();
  },
  'm-fb-copy': async () => {
    const t = feedbackText();
    try { await navigator.clipboard.writeText(t); toast('복사했어요. 개발 대화에 붙여 넣어 주세요.'); }
    catch (e) { openSheet(`<h3 class="sheet-title">이상한 답 모음</h3><textarea rows="12" readonly style="width:100%">${esc(t)}</textarea>`); }
  },
  'm-fb-clear': (ctx) => confirmSheet('모아 둔 답을 비울까요?', '', '비우기', () => { clearFeedback(); ctx.render(); }),
  'm-update': async () => {
    toast('새 버전을 확인하는 중…');
    try {
      const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration();
      if (reg) await reg.update();
    } catch (e) {}
    setTimeout(() => location.reload(), 900);
  },
  'm-profile': (ctx) => {
    const p = ctx.state.profile;
    const v = (id) => document.getElementById(id).value.trim();
    const by = num(v('p-by')), h = num(v('p-h')), pt = num(v('p-pt'), 0), prot = num(v('p-prot'));
    if (by != null && (by < 1950 || by > 2015)) { toast('출생 연도를 확인해 주세요'); return; }
    if (h != null && (h < 120 || h > 230)) { toast('키를 확인해 주세요'); return; }
    if (prot != null && (prot < 40 || prot > 300)) { toast('단백질 목표를 확인해 주세요'); return; }
    p.name = v('p-name') || '보스';
    p.birthYear = by; p.heightCm = h; p.sex = v('p-sex');
    p.ptLeft = Math.max(0, Math.round(pt));
    p.proteinTarget = prot;
    if (!weeklyOf(ctx.state)) {
      const ws = +v('p-ws');
      const order = [...document.querySelectorAll('[data-split-i]')].map((s) => s.value);
      p.weeklySessions = ws;
      const base = ['chest', 'back', 'legs', 'chest', 'back', 'legs'];
      p.split = Array.from({ length: ws }, (_, i) => order[i] || base[i]);
    }
    ctx.save(); ctx.render(); toast('저장했어요');
  },
  'm-inbody': (ctx) => openInbody(ctx),
  'm-weekly': (ctx) => openWeekly(ctx),
  'm-ib-rm': (ctx, el) => confirmSheet('이 인바디 기록을 지울까요?', '', '지우기', () => {
    ctx.state.inbody = ctx.state.inbody.filter((x) => x.id !== el.dataset.v); ctx.save(); ctx.render();
  }, { danger: true }),
  'm-cal-add': (ctx) => {
    const name = document.getElementById('m-cal-name').value.trim();
    const url = document.getElementById('m-cal-url').value.trim();
    const role = document.getElementById('m-cal-role').value || guessRole(name);
    if (!name) { toast('캘린더 이름을 적어 주세요 (예: 아르바이트)'); return; }
    if (!/^(webcal|https?):\/\/\S+$/i.test(url)) { toast('webcal:// 또는 https:// 로 시작하는 링크를 붙여넣어 주세요'); return; }
    const list = calendarsOf(ctx.state.settings);
    if (list.some((c) => c.url === url)) { toast('이미 연결된 링크예요'); return; }
    if (list.length >= MAX_CALENDARS) { toast(`캘린더는 ${MAX_CALENDARS}개까지 연결할 수 있어요`); return; }
    list.push(cleanCalendar({ name, url, role }));
    ctx.state.settings.calendars = list; ctx.save();
    toast(`「${name}」 추가 · ${ROLES[role].short} 역할`);
    ctx.refreshCalendar(true);
  },
  'm-cal-rm': (ctx, el) => {
    const c = calendarsOf(ctx.state.settings).find((x) => x.id === el.dataset.v);
    if (!c) return;
    confirmSheet(`「${c.name}」 연결을 해제할까요?`, '이 캘린더에서 자동으로 들어온 앞으로의 근무도 함께 빠져요. 지난 기록과 직접 넣은 근무는 그대로예요.', '해제', () => {
      ctx.state.settings.calendars = calendarsOf(ctx.state.settings).filter((x) => x.id !== c.id);
      const gone = ctx.state.shifts.filter((s) => s.src === 'ics' && s.cal === c.id && s.date >= ctx.today);
      ctx.state.shifts = ctx.state.shifts.filter((s) => !gone.includes(s));
      [...new Set(gone.map((s) => weekStart(s.date)))].forEach((ws) => { ensureWeek(ctx.state, ws); planWeek(ctx.state, ws, ctx.today > ws ? ctx.today : ws); });
      ctx.save(); ctx.refreshCalendar(true);
    });
  },
  'm-cal-role': (ctx, el) => {
    const list = calendarsOf(ctx.state.settings);
    const c = list.find((x) => x.id === el.dataset.v);
    if (!c || !ROLES[el.value]) return;
    c.role = el.value;
    ctx.state.settings.calendars = list;
    // 역할이 바뀌면 이 캘린더에서 온 앞으로의 근무를 새 역할로 다시 맞춘다
    ctx.state.shifts = ctx.state.shifts.filter((s) => !(s.src === 'ics' && s.cal === c.id && s.date >= ctx.today));
    ctx.save(); toast(`「${c.name}」 → ${ROLES[c.role].short}`);
    ctx.refreshCalendar(true);
  },
  'm-cal-refresh': (ctx) => ctx.refreshCalendar(true),
  'm-words': (ctx) => {
    ctx.state.settings.shiftWords = words(document.getElementById('m-words').value);
    ctx.state.settings.tutorWords = words(document.getElementById('m-twords').value);
    ctx.save(); toast('저장했어요');
  },
  'm-ai': (ctx, el) => { ctx.state.settings.ai = el.checked; ctx.save(); },
  'm-signin': (ctx) => {
    const e = document.getElementById('m-email').value.trim(), pw = document.getElementById('m-pw').value;
    if (!e || !pw) { toast('이메일과 비밀번호를 넣어 주세요'); return; }
    S().signIn(e, pw).then(() => { toast('로그인했어요. 기록을 불러오는 중…'); ctx.render(); }).catch((er) => { toast(er.message || '로그인 실패'); ctx.render(); });
  },
  'm-signup': (ctx) => {
    const e = document.getElementById('m-email').value.trim(), pw = document.getElementById('m-pw').value;
    if (!e || pw.length < 6) { toast('이메일과 6자 이상 비밀번호를 넣어 주세요'); return; }
    S().signUp(e, pw).then(() => { toast('가입했어요. 메일 인증이 필요하면 메일함을 확인해 주세요.', 4000); ctx.render(); }).catch((er) => { toast(er.message || '가입 실패'); ctx.render(); });
  },
  'm-signout': (ctx) => confirmSheet('로그아웃할까요?', '이 기기의 기록은 그대로 남아요.', '로그아웃', () => { S().signOut(); setTimeout(() => ctx.render(), 300); }),
  'm-syncnow': (ctx) => { S().syncNow().then(() => toast('동기화했어요')).catch((e) => toast(e.message || '동기화 실패')).finally(() => ctx.render()); },
  'm-food-add': (ctx) => {
    const list = foodsOf(ctx.state).map((f) => ({ ...f }));
    list.push({ id: uid(), name: '새 음식', p: 10, k: 150 });
    ctx.state.settings.foods = list; ctx.save(); ctx.render();
  },
  'm-foods': (ctx) => {
    const list = foodsOf(ctx.state).map((f, i) => ({
      ...f,
      name: (document.querySelector(`[data-fn="${i}"]`)?.value || f.name).trim() || f.name,
      p: Math.max(0, Math.min(100, Math.round(num(document.querySelector(`[data-fp="${i}"]`)?.value, f.p)))),
      k: Math.max(0, Math.min(3000, Math.round(num(document.querySelector(`[data-fk="${i}"]`)?.value, f.k || 0))))
    }));
    ctx.state.settings.foods = list; ctx.save(); toast('저장했어요');
  },
  'm-foods-reset': (ctx) => { ctx.state.settings.foods = null; ctx.save(); ctx.render(); toast(`기본 ${DEFAULT_FOODS.length}개로 되돌렸어요`); },
  'm-export': (ctx) => {
    const blob = new Blob([JSON.stringify(ctx.state, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `winter-arc-${ctx.today}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  'm-import': (ctx, el) => {
    const f = el.files && el.files[0];
    if (!f) return;
    f.text().then((txt) => {
      let data;
      try { data = JSON.parse(txt); } catch (e) { toast('백업 파일을 읽지 못했어요'); return; }
      if (!data || typeof data !== 'object' || !data.profile) { toast('Winter Arc 백업 파일이 아니에요'); return; }
      confirmSheet('백업으로 복원할까요?', '지금 기록을 백업 내용으로 바꿔요.', '복원', () => {
        ctx.replaceState(normalize(data)); toast('복원했어요');
      });
    });
    el.value = '';
  },
  'm-reset': (ctx) => confirmSheet('처음부터 다시 시작할까요?', '이 기기의 Winter Arc 기록이 모두 지워져요. 먼저 백업 파일을 받아 두세요. (로그인 중이면 다음에 열 때 클라우드 기록을 다시 불러와요)', '모두 지우기', () => {
    try { localStorage.removeItem(KEY); } catch (e) {}
    location.reload();
  }, { danger: true })
};
