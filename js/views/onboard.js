/* 처음 시작 — 4단계. 개인 정보는 코드에 넣지 않고 여기서 받는다 */
import { esc, uid, num, today as todayOf, isYmd, weekStart } from '../core.js';
import { SPLITS } from '../health.js';
import { ensureWeek, defaultTargets } from '../plan.js';
import { toast } from '../ui.js';
import { ARC, arcInfo } from '../arc.js';

const STEPS = 4;

export function render(ctx) {
  const st = ctx.onboard || (ctx.onboard = { step: 0 });
  const p = ctx.state.profile;
  const dots = `<div class="ob-dots">${Array.from({ length: STEPS }, (_, i) => `<i class="${i <= st.step ? 'on' : ''}"></i>`).join('')}</div>`;
  let body = '';
  if (st.step === 0) {
    body = `<div class="ob-hero"><div class="snow" aria-hidden="true"></div><div class="wm">WINTER <em>ARC</em></div><div class="tiny sub">by FRIDAY</div></div>
      <p class="greet">반갑습니다, 보스. FRIDAY입니다.</p>
      <p class="lead">${+ARC.start.slice(5, 7)}월 ${+ARC.start.slice(8)}일 월요일부터 ${arcInfo(ARC.start).total}일, 운동·식단·마음을 같이 챙길게요. 시작 전에 세 가지만 약속하죠.</p>
      <ol class="rules">
        <li><b>작게 시작합니다.</b> 첫 주 목표는 일부러 한 단계 낮게 잡아요.</li>
        <li><b>목표는 기본과 도전, 두 개.</b> 기본만 채워도 그 주는 성공이에요.</li>
        <li><b>놓치면 실패가 아니라 조정.</b> 하루 빠지면 FRIDAY가 이번 주를 다시 맞춰 드려요. 두 번 연속만 피하면 됩니다.</li>
      </ol>
      <button class="btn primary block mt" data-act="ob-next">시작하기</button>
      <button class="btn ghost block mt-s" data-act="ob-login">다른 기기에서 쓰고 있어요 — 로그인</button>`;
  } else if (st.step === 1) {
    body = `<h2 class="title">기본 정보</h2><p class="sub">칼로리·단백질 목표 계산에만 써요. 이 기기와 내 계정에만 저장돼요.</p>
      <div class="grid2">
        <label>호칭<input id="ob-name" maxlength="10" value="${esc(p.name)}"></label>
        <label>출생 연도<input id="ob-by" type="number" inputmode="numeric" placeholder="예: 2007" value="${esc(p.birthYear ?? '')}"></label>
        <label>키 (cm)<input id="ob-h" type="number" inputmode="decimal" value="${esc(p.heightCm ?? '')}"></label>
        <label>성별<select id="ob-sex"><option value="M" ${p.sex === 'M' ? 'selected' : ''}>남</option><option value="F" ${p.sex === 'F' ? 'selected' : ''}>여</option></select></label>
      </div>
      <h3 class="sec mt">최근 인바디</h3>
      <div class="grid2">
        <label class="span2">측정일<input id="ob-d" type="date" value="${esc(st.ibDate || todayOf())}"></label>
        <label>체중 (kg)<input id="ob-w" type="number" inputmode="decimal" step="0.1"></label>
        <label>골격근량 (kg)<input id="ob-m" type="number" inputmode="decimal" step="0.1"></label>
        <label class="span2">체지방률 (%)<input id="ob-f" type="number" inputmode="decimal" step="0.1"></label>
      </div>
      <div class="row gap mt"><button class="btn ghost" data-act="ob-back">이전</button><button class="btn primary grow" data-act="ob-save1">다음</button></div>`;
  } else if (st.step === 2) {
    body = `<h2 class="title">운동 설정</h2>
      <label>주 운동 횟수<select id="ob-ws">${[3, 4, 5, 6].map((n) => `<option ${p.weeklySessions === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <div class="lbl">분할 (순서대로 돌아가요)</div>
      <div class="split-preview">${p.split.map((s) => `<span>${esc(SPLITS[s].name)}</span>`).join('')}</div>
      <div class="tiny sub">하체 날을 뺀 날은 운동 후 복근 + 유산소 20~30분. 「나」에서 순서를 바꿀 수 있어요.</div>
      <label class="mt">남은 PT 회차<input id="ob-pt" type="number" inputmode="numeric" min="0" max="100" value="${esc(p.ptLeft || 0)}"></label>
      <div class="tiny sub">PT 날은 트레이너 루틴이 우선이에요. FRIDAY는 기록하고 보조만 합니다.</div>
      <div class="row gap mt"><button class="btn ghost" data-act="ob-back">이전</button><button class="btn primary grow" data-act="ob-save2">다음</button></div>`;
  } else {
    const t = defaultTargets(ctx.state, weekStart(todayOf()));
    body = `<h2 class="title">첫 주 목표</h2>
      <p class="lead">첫 주는 이렇게 가요. 일부러 작게 잡았습니다.</p>
      <ul class="rv">
        <li class="base"><span>운동</span><b>기본 ${t.workout.base}회</b><em>도전 ${t.workout.stretch}회</em></li>
        <li class="base"><span>단백질 목표</span><b>기본 ${t.protein.base}일</b><em>도전 ${t.protein.stretch}일</em></li>
        <li class="base"><span>저녁 체크인</span><b>기본 ${t.checkin.base}일</b><em>도전 ${t.checkin.stretch}일</em></li>
      </ul>
      <p class="sub">일요일엔 2분 회고를 하고, 실적에 맞춰 다음 주 목표를 FRIDAY가 제안해요. 잘 되면 올리고, 힘들면 줄입니다.</p>
      <p class="sub">알바·과외 일정은 매주 「이번 주」에 넣어 주세요. 운동 요일을 거기에 맞춰 옮겨 드려요.</p>
      <div class="row gap mt"><button class="btn ghost" data-act="ob-back">이전</button><button class="btn primary grow" data-act="ob-done">Winter Arc 시작</button></div>`;
  }
  return `<div class="onboard">${dots}${body}</div>`;
}

export const actions = {
  'ob-next': (ctx) => { ctx.onboard.step = 1; ctx.render(); },
  'ob-back': (ctx) => { ctx.onboard.step = Math.max(0, ctx.onboard.step - 1); ctx.render(); },
  'ob-login': (ctx) => { ctx.state.profile.setupDone = true; ctx.save(); ctx.go('me'); toast('로그인하면 다른 기기의 기록을 불러와요'); },
  'ob-save1': (ctx) => {
    const v = (id) => document.getElementById(id).value.trim();
    const p = ctx.state.profile;
    const by = num(v('ob-by')), h = num(v('ob-h'));
    const w = num(v('ob-w')), m = num(v('ob-m')), f = num(v('ob-f')), d = v('ob-d');
    if (by == null || by < 1950 || by > 2015) { toast('출생 연도를 확인해 주세요'); return; }
    if (h == null || h < 120 || h > 230) { toast('키를 확인해 주세요'); return; }
    if (w == null || w < 30 || w > 200) { toast('체중을 넣어 주세요 — 목표 계산에 꼭 필요해요'); return; }
    if (f != null && (f < 3 || f > 60)) { toast('체지방률을 확인해 주세요'); return; }
    if (m != null && (m < 10 || m > 80)) { toast('골격근량을 확인해 주세요'); return; }
    p.name = v('ob-name') || '보스'; p.birthYear = by; p.heightCm = h; p.sex = v('ob-sex');
    const date = isYmd(d) ? d : todayOf();
    ctx.state.inbody = ctx.state.inbody.filter((x) => x.date !== date);
    ctx.state.inbody.push({ id: uid(), date, weight: w, smm: m, fatPct: f });
    ctx.save(); ctx.onboard.step = 2; ctx.render();
  },
  'ob-save2': (ctx) => {
    const p = ctx.state.profile;
    const ws = +document.getElementById('ob-ws').value;
    const base = ['chest', 'back', 'legs', 'chest', 'back', 'legs'];
    p.weeklySessions = ws;
    p.split = Array.from({ length: ws }, (_, i) => p.split[i] || base[i]);
    p.ptLeft = Math.max(0, Math.round(num(document.getElementById('ob-pt').value, 0)));
    ctx.save(); ctx.onboard.step = 3; ctx.render();
  },
  'ob-done': (ctx) => {
    ctx.state.profile.setupDone = true;
    ensureWeek(ctx.state, weekStart(ctx.today));
    ctx.save(); ctx.onboard = null; ctx.go('today');
    toast('시작합니다. 오늘 할 일은 세 가지뿐이에요.', 3200);
  }
};
