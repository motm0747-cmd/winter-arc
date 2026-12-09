# ❄️ Winter Arc by FRIDAY

A personal coaching web app for one winter break (2026‑12‑18 → 2027‑03‑01, 74 days).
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

- **Today**: D‑day and phase, recovery card, FRIDAY morning briefing (calendar, shifts, sleep), "today's three things" (workout, protein, check‑in), daily quote (every quote has a verifiable source).
- **Workout**: freely editable routine for each split (reorder, supersets, bodyweight exercises, alternative-exercise notes). **FRIDAY routine check** gives weekly sets per muscle, estimated session length and order/balance tips, plus optional AI advice. Today's suggested routine by split, with double progression (upper body +2.5 kg, lower body +5 kg). Set logging (weight × reps × RPE), the previous session's numbers, a strength‑drop warning during the cut, deload weeks, a PT session counter.
- **Food**: phase targets (maintenance → −500 kcal), meal logging in protein "blocks" (clean / regular / free meal), weekly bars, 7‑day average weight trend.
- **This week**: base/stretch progress, daily schedule (shifts and planned workouts), adding shifts, auto‑reschedule, calendar import, review, adjustment history, mindset cards.
- **Me**: profile, InBody history, sync, calendar link, AI toggle, protein block editor, backup and restore.

### Arc phases
| Dates | Phase | Diet |
|---|---|---|
| 12/18–12/20 | Setup | Maintenance |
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
3. **AI**: it reuses Flow's `ai` function as is. Nothing extra to set up.
4. **GitHub Pages**: Settings → Pages → Deploy from branch → `main` / root.
5. **iPhone**: open the Pages address in Safari → Share → **Add to Home Screen**. Then log in under "나 → 계정" (Me → Account) with your FRIDAY Flow account.
6. **Calendar links (up to 10)**: in the iPhone Calendar app → Calendars → (i) next to each calendar → turn on **Public Calendar** → Share Link → add it under "나 → 캘린더 연결" (Me → Calendar) one calendar at a time.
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
- If you change any file, bump `CACHE` in `sw.js`.

## Roadmap

- **Phase 1.5**: 8 AM morning push (Web Push with VAPID + Supabase cron). Needs iOS 16.4+ and the app on the home screen.
- **Phase 2 · Money agent**: read income, spending and savings goals from FRIDAY Flow, and show weekly shift hours with the expected pay and feasibility.
- **Phase 3 · Mental agent**: periodic PHQ‑9 / GAD‑7 self‑checks with interpretation, stress patterns, and a warmer coaching tone.
- **Academic agent**: prep for the new semester.

## References

- Mifflin MD, St Jeor ST et al. (1990). *Am J Clin Nutr* 51(2):241–247. BMR formula.
- Helms ER, Aragon AA, Fitschen PJ (2014). *J Int Soc Sports Nutr* 11:20. Rate of weight loss and protein intake for natural bodybuilders.
- Morton RW et al. (2018). *Br J Sports Med* 52(6):376–384. Protein intake and muscle gain.
- Breines JG, Chen S (2012). *Pers Soc Psychol Bull* 38(9):1133–1143. Self‑compassion and motivation to improve.
- Gollwitzer PM (1999). *Am Psychol* 54(7):493–503. Implementation intentions (if‑then plans).
- Lally P et al. (2010). *Eur J Soc Psychol* 40(6):998–1009. Habit formation; a single missed day doesn't hurt the habit.
