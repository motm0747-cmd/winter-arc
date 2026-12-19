# ❄️ Winter Arc by FRIDAY

A personal coaching web app for one winter break (2026‑12‑21 Mon → 2027‑03‑01, 71 days).
It's part of the FRIDAY project, and FRIDAY calls you "보스" (boss).

> **This app isn't designed for perfection. It's designed so you don't quit.**
> When a day falls apart, it helps you adjust the week and get back on the next day.

## Core principles

| Principle | How the app does it |
|---|---|
| **Start small** | Week 1 targets come in two tiers: base (achievable in a bad week) and stretch. The base is set one below your usual count. |
| **A missed day isn't a failure** | The app asks why the day slipped (time / tiredness / motivation / schedule / sick / forgot), then offers three options: ① reschedule into the remaining days, ② lower this week's targets, ③ a 20‑minute minimal version today. FRIDAY recommends the option that fits the reason. |
| **Never miss twice** | Your streak only breaks after two empty days in a row. After two misses, FRIDAY recommends something very small for today, not catching up. |
| **No overreach** | Reschedule warns you when it would mean training every remaining day. Picking the minimal version after two misses lowers the stretch target by one. If you set a target above last week's actual result, you get a warning. |
| **Next week comes from your results** | The weekly review proposes next week's targets from what you actually did, plus one if‑then experiment. |
| **"오늘 힘들어요" ("I'm struggling today")** | One tap switches today to the minimal version before the day is lost. |
| **Rules compute, AI only phrases** | Calories, progression and rescheduling are all rule‑based. The AI (Gemini, via FRIDAY Flow's `ai` function) only phrases the morning briefing, once a day. The app works fully even if the AI fails. Check‑in notes are never sent to the AI. |

## Features

Five tabs: **오늘** (Today · This week), **운동** (Workout), **식단** (Food), **생활** (Life: Mind · Money) and **나** (Me). The **FRIDAY** button in the header opens one chat that sees all areas at once.

- **Today**: D‑day and phase, recovery card, FRIDAY morning briefing (calendar, shifts, sleep), "today's three things" (workout, protein, check‑in), daily quote (every quote has a verifiable source).
- **Workout**: freely editable routine for each split (reorder, supersets, bodyweight exercises, alternative-exercise notes). **FRIDAY routine check** gives weekly sets per muscle, estimated session length and order/balance tips, plus optional AI advice. Today's suggested routine by split, with double progression (upper body +2.5 kg, lower body +5 kg). **Weekly routine**: choose "FRIDAY auto" (FRIDAY picks training days around shifts) or **fixed weekdays** (pick chest / back / legs / rest for each day, Mon–Sun). Fixed days are kept even on shift days, which are flagged "근무 김" (long shift); a missed session can still move to a rest day, a lowered target rests the later days first, and one day can be changed in This week without touching the table. Set logging (weight × reps × RPE), the previous session's numbers, a strength‑drop warning during the cut, deload weeks, a PT session counter.
- **Food**: targets are **agreed with FRIDAY in conversation**, not fixed up front. FRIDAY proposes calories/protein/fat per period (e.g. "adapt · maintenance" → "first cut"), you can edit the numbers on the proposal card, and safety rules check them before anything is saved (calories ≥ max(BMR, maintenance − 1000), protein ≥ 1.6 g/kg, fat ≥ 0.6 g/kg, warning when weekly loss exceeds 1 %). FRIDAY sets a check‑in date and asks to talk again when it arrives, when a period ends or when the phase changes. **Log by describing** ("lunch: gukbap, dinner: 2 chicken breasts") → FRIDAY estimates protein/kcal per item → you confirm and save. **FRIDAY diet review** of today's meals (automatic once per evening once two or more meals are logged) and a weekly look‑back. Protein blocks, weekly bars and the 7‑day weight trend remain as before. Without login, a rule‑based default plan can be applied by hand.
- **FRIDAY (header button)**: one conversation across training, food, money and mind. It gets a short summary of each area and may propose one thing per reply (a meal log, a diet plan, a savings goal or a small action), each shown as a card you apply yourself. Crisis wording is caught before the AI, as in mind talk.
- **Money**: next part‑time paycheck (net estimate and pay date) computed from synced shifts with minimum wage, unpaid breaks, night premium, weekly holiday pay and employee social‑insurance shares; tutoring income; a read‑only summary of the FRIDAY Flow account book (this month vs the 3‑month average, top categories, cash); a savings goal set with FRIDAY in conversation, with feasibility checked by rules (on track / tight / stretch / hard); an AI money briefing. **Payslip calibration**: enter the real net amount of a past payslip and later estimates are scaled by that ratio (accepted only between 0.6× and 1.4× of the estimate).
- **This week**: base/stretch progress, daily schedule (shifts and planned workouts), adding shifts, auto‑reschedule, calendar import, review, adjustment history, mindset cards.
- **Mind**: 14‑day mood/energy/stress chart from the evening check‑in; rule‑computed patterns (mood on workout vs. rest days, sleep > 6 h, shift days, protein target, lowest weekday — only with ≥ 3 days on each side, shown as correlation, not cause). PHQ‑9 / GAD‑7 self‑check every 2 weeks (sooner after 3 low‑mood days), with history and score bands; at 10+ the app suggests talking to a campus counseling center or a community mental health center. **FRIDAY mind talk**: warm, non‑judgmental, CBT / behavioural‑activation style; agrees one small action (≈10 min) that shows on Today and can be ticked off. Weekly mind look‑back. When things are hard, the whole app softens (morning briefing suggests the minimal workout).
  - **Safety first**: if PHQ‑9 item 9 is above 0, or a chat message contains crisis wording, the app shows 109 (suicide prevention line), 1577‑0199 (mental health crisis line) and 119 immediately, before any AI reply, and keeps a safety card at the top of Today for 14 days.
  - **Privacy**: score sharing with the AI is opt‑in. Never sent: check‑in notes, item‑level answers. Item wording is a self‑check translation and may differ slightly from the official Korean versions.
- **Me**: profile, InBody history, sync, calendar link, AI toggle, notifications, protein block editor, backup and restore, app version with an update check.
  - **Odd answers**: tap 「이상해요」 under any FRIDAY reply; it's kept on this device only (max 40), together with replies whose proposal format broke. Me → FRIDAY · AI → 복사 copies them for debugging.
- **Notifications (Web Push)**: morning briefing (today's split or rest, protein target, work start, small actions) and evening check‑in reminder. On shift days the evening one moves to 30 min after the shift ends (latest 23:30). After 2+ days with no record, the morning one becomes a gentle "start again". Notification text never contains mood, scores or notes.

### How FRIDAY uses AI
The AI is Google Gemini on the **free tier**, called through the edge function. Google may use free‑tier inputs to improve its products, so the app says so where you turn sharing on, and keeps sensitive data out (below). Requests time out after 30 s; a quota error shows a "free usage limit" message, and every feature keeps working on rules alone.

Rules calculate, FRIDAY talks and proposes. Every AI proposal comes back as JSON, is validated and clamped by rules, and changes nothing until you tap "apply". Prompts stay under the 12,000‑character limit of the shared `ai` edge function. Never sent: check‑in diary notes, calendar event titles, Flow transaction memos (Flow data is read only and only a summary is cached for 30 minutes).

### Arc phases
| Dates | Phase | Diet |
|---|---|---|
| before 12/21 | Prep (not counted) | — |
| 12/21–1/10 | 1 · Adapt | Maintenance (while PT continues) |
| 1/11–1/31 | 2 · Accelerate | −500 kcal |
| 2/1–2/7 | Deload (Lunar New Year) | Maintenance |
| 2/8–2/28 | 3 · Peak | −500 kcal |
| 3/1 | Finish | — |

## Setup (one time)

1. **Supabase**: in the FRIDAY Flow project's SQL Editor, run all of [`supabase/schema.sql`](supabase/schema.sql). It only adds new tables and doesn't touch Flow's data.
2. **Calendar function**: deploy it with the Supabase CLI:
   ```bash
   supabase functions deploy arc-calendar --project-ref <project-ref>
   ```
   It only fetches iCloud and Google calendar links.
3. **AI (FRIDAY chat, reviews, briefings)**: deploy the `ai` function (a copy of Flow's, in `supabase/functions/ai`) and give it a Gemini key:
   ```bash
   supabase functions deploy ai --project-ref <project-ref>
   ```
   ```bash
   supabase secrets set GEMINI_API_KEY=<your Gemini API key> --project-ref <project-ref>
   ```
   The key stays on the server; only signed-in users can call the function. Anyone who can sign up to the project can use your key, so turn off new sign‑ups (Authentication → Sign In / Providers → "Allow new users to sign up") once your account exists. If the function's URL ends in something other than `/ai` (e.g. `/functions/v1/ai-flow-ai`), put that last part in `aiFunction` in `config.js`; the app also tries `ai` and `ai-flow-ai` on its own. If the app says "서버 AI 함수를 찾지 못했어요" ("couldn't find the server AI function (ai)"), the function is missing from the project named in the message.
4. **Notifications (optional)**:
   1. SQL Editor → run part ① (tables) of [`supabase/push.sql`](supabase/push.sql).
   2. Deploy `supabase/functions/arc-push`:
      ```bash
      supabase functions deploy arc-push --project-ref <project-ref>
      ```
      If its URL doesn't end in `/arc-push`, put the last part in `pushFunction` in `config.js`.
   3. Edge Functions → Secrets: `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` must exist (shared with FRIDAY Flow; the public one must equal `vapidPublic` in `config.js`). Add `ARC_CRON_SECRET` with any long random string.
   4. In `push.sql` part ②, replace `<ANON_KEY>` (the public anon key from `config.js`) and `<CRON_SECRET>` (the same random string), then run it. It calls the function every 30 minutes.
   5. On the iPhone (iOS 16.4+, app opened from the home screen): 나 → 알림 → 켜기, then 테스트 알림 and 알림 점검.
5. **GitHub Pages**: Settings → Pages → Deploy from branch → `main` / root.
6. **iPhone**: open the Pages address in Safari → Share → **Add to Home Screen**. Then log in under "나 → 계정" (Me → Account) with your FRIDAY Flow account.
7. **Calendar links (up to 10)**: in the iPhone Calendar app → Calendars → (i) next to each calendar → turn on **Public Calendar** → Share Link → add it under "나 → 캘린더 연결" (Me → Calendar) one calendar at a time.
   Choose a role for each calendar: **알바** (every event is a shift) / **과외** (every event is tutoring) / **단어로 알아보기** (an event counts as a shift only if its title contains a keyword) / **브리핑에만 표시** (shown in the briefing only).
   Shifts within the next 3 weeks are synced into "이번 주" (This week) automatically and used when placing workouts. Event titles are not sent to the AI.

Personal data (body stats, records) is never in the code. You enter it during onboarding. It's stored on the device, and in Supabase only for the signed‑in account (with RLS).

## Development

No build step. Plain static files plus ES modules.

```bash
npm i -D playwright   # if it isn't installed already
npm test              # unit tests + Playwright run on an iPhone‑sized screen
```

- `tests/unit.test.mjs`: Arc timeline, calories and macros, progression, rescheduling, recovery options, streak, review, ICS parsing, and more.
- `tests/e2e.mjs`: onboarding, full sweep of every screen on 9 dates, recovery flow, logging, review, corrupted storage, check‑in, and more.
- If you change any file, bump `VERSION` in `js/version.js` and `CACHE` in `sw.js` together. The service worker fetches network‑first with `no-cache`, checks for a new version every 30 minutes and shows a "새 버전" (new version) bar.

## Roadmap

- ~~Phase 1.5 · Notifications~~: done (Web Push with VAPID + Supabase cron, morning / evening / restart). Needs iOS 16.4+ and the app on the home screen.
- ~~Phase 2 · Money agent~~: done (pay estimate, Flow read‑only summary, savings goal with FRIDAY).
- **Phase 1.5b**: KakaoTalk "send to me" notifications as an alternative to Web Push.
- ~~Phase 3 · Mental agent~~: done (check‑in patterns, PHQ‑9 / GAD‑7 every 2 weeks, FRIDAY mind talk with small actions, safety card).
- **Academic agent**: prep for the new semester.

## References

Pay rules (estimates only; your payslip wins):
- Minimum Wage Commission / Ministry of Employment and Labor: hourly minimum wage ₩10,320 (2026), ₩10,700 (2027).
- Labor Standards Act art. 54 (breaks), art. 56 (night work +50 %, workplaces with 5+ employees), art. 55 (weekly paid holiday, 15 h+/week).
- Employee shares: national pension 4.75 % (2026) → 5 % (2027, pension reform); health insurance 3.595 % (rate frozen for 2027); long‑term care 13.14 % → 13.90 % of the health premium; employment insurance 0.9 %. No deductions shown under 60 h/month (simplified).


- Mifflin MD, St Jeor ST et al. (1990). *Am J Clin Nutr* 51(2):241–247. BMR formula.
- Helms ER, Aragon AA, Fitschen PJ (2014). *J Int Soc Sports Nutr* 11:20. Rate of weight loss and protein intake for natural bodybuilders.
- Morton RW et al. (2018). *Br J Sports Med* 52(6):376–384. Protein intake and muscle gain.
- Breines JG, Chen S (2012). *Pers Soc Psychol Bull* 38(9):1133–1143. Self‑compassion and motivation to improve.
- Gollwitzer PM (1999). *Am Psychol* 54(7):493–503. Implementation intentions (if‑then plans).
- Kroenke K, Spitzer RL, Williams JBW (2001). *J Gen Intern Med* 16(9):606–613. PHQ‑9 and its severity bands.
- Spitzer RL, Kroenke K, Williams JBW, Löwe B (2006). *Arch Intern Med* 166(10):1092–1097. GAD‑7.
- Ministry of Health and Welfare: suicide prevention hotlines unified into 109 (from January 2024).
- Lally P et al. (2010). *Eur J Soc Psychol* 40(6):998–1009. Habit formation; a single missed day doesn't hurt the habit.
