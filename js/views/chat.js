/* FRIDAY 대화 시트 — 식단 목표·돈 이야기에 같이 쓴다
 * cfg = {
 *   topic, title, sub,
 *   prompt(history, userText) → 프롬프트 문자열,
 *   read(json) → 제안 객체 | null,          (AI 답의 JSON 블록을 앱이 검증한 결과)
 *   card(prop, msg) → 제안 카드 HTML,        (편집 가능한 입력 포함 가능)
 *   apply(prop, cardEl, msg) → true 면 적용됨,
 *   chips: ['빠른 답', …]
 * } */
import { esc } from '../core.js';
import { openSheet, toast, confirmSheet } from '../ui.js';
import { logFeedback, triedJson } from '../feedback.js';
import { ask, aiReady, aiBlocker, extractJson, speech, chatOf, pushChat, clearChat, fmtSpeech } from '../friday.js';

export function openChat(ctx, cfg) {
  let busy = false, err = '';
  const state = ctx.state;

  const msgHtml = (m) => {
    if (m.role === 'me') return `<div class="msg me"><p>${esc(m.text)}</p></div>`;
    if (m.safety) return `<div class="msg fri safety"><div class="fr-tag">FRIDAY · 안전 먼저</div><p>${esc(m.text)}</p>${cfg.safetyHtml ? cfg.safetyHtml() : ''}</div>`;
    const card = m.proposal ? `<div class="prop ${m.applied ? 'applied' : ''}" data-mid="${m.id}">${cfg.card(m.proposal, m)}
      ${m.applied ? '<div class="prop-done">✓ 적용했어요</div>' : '<button class="btn primary block mt-s" data-apply>이대로 적용</button>'}</div>` : '';
    return `<div class="msg fri"><div class="fr-tag">FRIDAY</div>${fmtSpeech(m.text, esc) || (m.proposal ? '<p>제안을 정리했어요.</p>' : '')}${card}
      <button class="fb ${m.flagged ? 'on' : ''}" data-flag="${m.id}" aria-label="이상한 답으로 표시">${m.flagged ? '표시함' : '이상해요'}</button></div>`;
  };

  const body = () => {
    const hist = chatOf(state, cfg.topic);
    return `<div class="chat-head"><div><div class="fr-tag">FRIDAY</div><h3 class="sheet-title">${esc(cfg.title)}</h3>${cfg.sub ? `<div class="tiny sub">${esc(cfg.sub)}</div>` : ''}</div>
        ${hist.length ? '<button class="link tiny" data-new>새 대화</button>' : ''}</div>
      <div class="chat-log" id="chat-log">${hist.map(msgHtml).join('')}
        ${busy ? '<div class="msg fri typing"><div class="fr-tag">FRIDAY</div><p><i></i><i></i><i></i></p></div>' : ''}
        ${err ? `<div class="msg err"><p>${esc(err)}</p><button class="link tiny" data-retry>다시 시도</button></div>` : ''}
      </div>
      ${cfg.chips && cfg.chips.length ? `<div class="chips chat-chips">${cfg.chips.map((c) => `<button class="chip sm" data-chip="${esc(c)}" ${busy ? 'disabled' : ''}>${esc(c)}</button>`).join('')}</div>` : ''}
      <div class="chat-in"><textarea id="chat-text" rows="1" maxlength="500" placeholder="FRIDAY에게 말하기…" ${busy ? 'disabled' : ''}></textarea><button class="btn primary" data-send ${busy ? 'disabled' : ''} aria-label="보내기">↑</button></div>
      <div class="tiny mute">${esc(cfg.privacy || '대화 내용은 AI(Gemini, 무료 등급)로 보내져요. 체크인 메모는 보내지 않아요.')}</div>`;
  };

  let root = null;
  const draw = () => {
    if (!root || !root.isConnected) return;
    const keep = root.querySelector('#chat-text')?.value || '';
    root.innerHTML = body();
    const ta = root.querySelector('#chat-text');
    if (ta) { ta.value = keep; ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; }; ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(ta.value); } }; }
    const log = root.querySelector('#chat-log');
    if (log) log.scrollTop = log.scrollHeight;
    root.querySelector('[data-send]')?.addEventListener('click', () => send(root.querySelector('#chat-text').value));
    root.querySelectorAll('[data-chip]').forEach((b) => { b.onclick = () => send(b.dataset.chip); });
    root.querySelectorAll('[data-flag]').forEach((b) => {
      b.onclick = () => {
        const msg = (state.chat || []).find((m) => m.id === b.dataset.flag);
        if (!msg || msg.flagged) return;
        msg.flagged = true; ctx.save();
        logFeedback('bad', cfg.topic, msg.text + (msg.proposal ? '\n[제안] ' + JSON.stringify(msg.proposal) : ''));
        toast('표시했어요. 「나 → FRIDAY」에서 모아 볼 수 있어요.'); draw();
      };
    });
    root.querySelector('[data-retry]')?.addEventListener('click', () => { err = ''; run(lastUser); });
    root.querySelector('[data-new]')?.addEventListener('click', () => confirmSheet('대화를 새로 시작할까요?', '지금까지의 대화는 지워져요. 적용한 목표는 그대로예요.', '새로 시작', () => { clearChat(state, cfg.topic); ctx.save(); openChat(ctx, cfg); }));
    root.querySelectorAll('.prop [data-apply]').forEach((b) => {
      b.onclick = () => {
        const el = b.closest('.prop');
        const msg = (state.chat || []).find((m) => m.id === el.dataset.mid);
        if (!msg || !msg.proposal) return;
        if (cfg.apply(msg.proposal, el, msg)) { msg.applied = true; ctx.save(); draw(); ctx.render(); }
      };
    });
    if (cfg.mountCard) root.querySelectorAll('.prop').forEach((el) => cfg.mountCard(el));
  };

  let lastUser = '';
  async function run(userText) {
    const blocker = aiBlocker(state);
    if (blocker) { err = blocker; draw(); return; }
    busy = true; err = ''; draw();
    try {
      const hist = chatOf(state, cfg.topic);
      const prior = userText ? hist.slice(0, -1) : hist;          // 방금 보낸 말은 user 로 따로 넣는다
      const text = await ask(cfg.prompt(prior, userText));
      const json = extractJson(text);
      const prop = json ? cfg.read(json) : null;
      if (!prop && triedJson(text)) logFeedback('format', cfg.topic, text);   // 제안 형식이 깨진 답은 자동으로 모은다
      const said = speech(text);
      pushChat(state, cfg.topic, 'fri', said || (prop ? '' : text), prop ? { proposal: prop } : {});
      ctx.save();
    } catch (e) {
      err = `FRIDAY와 연결이 안 됐어요 — ${e.message || e}`;
    }
    busy = false; draw();
  }
  function send(text) {
    const t = String(text || '').trim();
    if (!t || busy) return;
    lastUser = t;
    pushChat(state, cfg.topic, 'me', t);
    const safe = cfg.guard ? cfg.guard(t) : '';
    if (safe) pushChat(state, cfg.topic, 'fri', safe, { safety: true });   // AI 답을 기다리지 않고 먼저
    ctx.save();
    const ta = root.querySelector('#chat-text'); if (ta) ta.value = '';
    run(t);
  }

  openSheet(body(), {
    tall: true,
    onMount: (el) => {
      root = el; draw();
      if (!chatOf(state, cfg.topic).length) {
        if (aiReady(state)) run('');
        else { err = aiBlocker(state); draw(); }
      }
    },
    onClose: () => ctx.render()
  });
}

/* 한 번 묻고 끝나는 AI 검토 (식단 검토·머니 브리핑) — 결과는 state.aiCache 에 */
export async function runReview(ctx, key, sig, prompt, onDone) {
  const st = ctx.state;
  const blocker = aiBlocker(st);
  if (blocker) { toast(blocker); return; }
  ctx.reviewBusy = { ...(ctx.reviewBusy || {}), [key]: true };
  onDone && onDone();
  try {
    const text = await ask(prompt);
    st.aiCache[key] = { text: speech(text).slice(0, 1500), sig, at: new Date().toISOString() };
    // 오래된 검토는 정리 (60개까지)
    const ks = Object.keys(st.aiCache).sort((a, b) => ((st.aiCache[a].at || '') < (st.aiCache[b].at || '') ? -1 : 1));
    ks.slice(0, Math.max(0, ks.length - 60)).forEach((k) => delete st.aiCache[k]);
    ctx.save();
  } catch (e) {
    toast(`FRIDAY 검토를 받지 못했어요 — ${e.message || e}`, 4000);
  }
  ctx.reviewBusy = { ...(ctx.reviewBusy || {}), [key]: false };
  onDone && onDone();
}
