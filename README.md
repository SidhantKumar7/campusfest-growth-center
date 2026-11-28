# CampusFest Growth Center: Attendee Growth (Challenge A)

**Sidhant Kumar** · IIT Kharagpur · RISA Labs Growth APM assignment

This repo is the working half of my submission. The strategy itself is in the 3-slide PDF. This README covers how I got to my numbers, what's sourced and what's assumed, how the product works, and where it falls short.

- **Live product:** https://claude.ai/artifact/CqGJmVCVupZhbQDBp4n7aj (hosted, with the AI analyst running on Claude)
- **Standalone deploy:** this folder, as-is, on Vercel (AI analyst running on Gemini). See [Setup](#setup).

---

## 1. The short version

| | Last edition (source data) | My base case | My stretch target |
|---|---|---|---|
| Verified attendees | **2,050** | **2,893** (~2,900) | **3,675** (~3,700) |
| Marketing spend | ₹2,74,000 | ₹3,00,000 | ₹3,00,000 |
| Cost per verified attendee | ₹134 | ₹104 | ₹82 |
| Registrations | 2,800 | 3,330 | 3,864 |

The same budget gets +41% (base) to +79% (stretch) more attendees. None of the gain needs more money: it comes from moving money toward the channels that actually got people through the gate, and from fixing the biggest leak, which was people who confirmed and then didn't come.

City: **Bengaluru**.

---

## 2. What the data says (sourced facts)

All figures below come from `Attendee_Dataset.xlsx` after applying the dataset's own rules. They're computed by `engine.js` and I cross-checked them independently in Python (pandas).

### Cleaning rules I applied (from the dataset's Read me / Field guide)
- **Snapshot dates** mean end of that day, IST. Nothing after the date is counted, so later outcomes never leak into earlier views.
- **Repeated IDs** are import copies and count once. Removed: 2 in daily marketing, 4 in registration history, 20 in check-ins.
- **Only external people** count toward goals. Excluded: 40 internal, 10 staff and 10 test people.
- **Attendance** needs `result = admitted` AND `verification = verified`. 50 denied and 30 pending/unverified check-ins don't count. Someone who came both days counts once.
- **Registration status** is the latest history version at or before the date. Reconfirmations update the same registration.
- **Spend** is the net ledger amount: 4 negative rows are vendor credits (₹−6,500 in total).
- **Reach/impressions** are platform event counts, not unique people.

### Final results (as of 20 Apr 2025, against the revised plan)
| Metric | Actual | Goal | % |
|---|---|---|---|
| Identified external people | 3,625 | 3,600 | 101% |
| Registered external people | 2,800 | 3,200 | 88% |
| Unique verified external visitors | 2,050 | 2,200 | 93% |
| Marketing spend | ₹2,74,000 | ₹3,00,000 budget | 91% |

The 2,050 visitors are 1,925 registered people plus 125 walk-ins. 725 people came on both days (1,430 on day 1, 1,345 on day 2).

### Per channel (this is the base of the whole model)
| Campaign | Spend | Leads | Regs | Confirmed | Visitors | Visit ÷ reg | ₹ / visitor |
|---|---|---|---|---|---|---|---|
| Student Referrals | 19,000 | 410 | 350 | 320 | 275 | 79% | 69 |
| Organic Search | 14,000 | 290 | 250 | 225 | 195 | 78% | 72 |
| College Partnerships | 31,000 | 500 | 450 | 420 | 385 | 86% | 81 |
| Community Groups | 16,000 | 250 | 200 | 185 | 165 | 83% | 97 |
| Campus Ambassadors | 42,000 | 600 | 520 | 480 | 390 | 75% | 108 |
| Paid Social | 93,000 | 960 | 680 | 580 | 340 | 50% | 274 |
| Creator Partners | 59,000 | 490 | 350 | 290 | 175 | 50% | 337 |

What stood out to me:
1. **Paid Social + Creators took 55% of spend but delivered 27% of attributed visitors.** Their problem isn't reach. Half of their registrants never came.
2. **575 confirmed people didn't show up** (77% of confirmed came). Another 117 were stuck on the waitlist (88) or still "interested" (29). This is the biggest single leak.
3. **All 80 gate problems** (denied or pending) came from Campus Ambassadors. That's a process issue, not a demand issue.
4. **Referrals and college clubs were the cheapest and most reliable channels**, but ran at small scale.
5. Registrations were the real miss (88% of goal). On 15 March the run-rate was 29.9 a day when 60.7 a day was needed. The app's time-travel view shows this 4 weeks before the fest.

---

## 3. City choice: Bengaluru

| Fact | Source |
|---|---|
| Bengaluru Urban has 1,106 colleges, the most of any district in India | AISHE 2021-22 (via Deccan Herald / Free Press Journal / Statista) |
| ~6.6 lakh students study in colleges in Bengaluru | Asianet Newsable (2019) |
| Karnataka's average college enrolment is 433 | AISHE 2023-24 (via Deccan Herald) |

Why it fits this plan: the plan leans on **college clubs and friend referrals**, and those work best where colleges are dense. Bengaluru has the densest college network in the country. Its downside is traffic, which is why day-of logistics and the walk-in drives sit in bet 4.

**Assumption:** about 40% of students (~2.6 lakh) live or study within an hour of the venue. The base case needs ~1.1% of that catchment to come.

---

## 4. The model: how I got 2,900 and 3,700

### Structure
For each channel *c*, starting from last edition's actuals:

```
cost per registration (new) = CPR_last × (new spend / last spend) ^ e      # diminishing returns
registrations               = new spend / cost per registration (new)
confirmed                   = registrations × confirm rate_last (+ lift)
visitors                    = confirmed × [1 − no-show_last × (1 − no-show cut)]
leads, reach                = registrations × (leads/regs)_last, (reach/regs)_last
```
Plus three things that don't come from media spend:
- **Squad loop:** extra referral registrations = (target referral rate − 14.3%) × non-referral registrations. Last edition had 350 referral registrations against 2,450 others, which is where 14.3% comes from.
- **Walk-ins** captured on the day.
- **Waitlist** seats released by confirm-or-release.

`e = 0.3` means each doubling of a channel's spend raises its cost per registration by ~23% (2^0.3 = 1.23). This is an assumption. I picked it to be deliberately cautious about scaling the cheap channels.

### Assumptions (the only things I changed)
| Lever | Base | Stretch | Why I think it's reasonable |
|---|---|---|---|
| Diminishing returns `e` | 0.3 | 0.2 | Assumption; stretch assumes the playbook transfers well |
| No-show cut (relative) | 26% | 40% | Reminders cut free-event no-shows by 15–30% (Ticket Fairy). Stretch adds confirm-or-release and QR passes |
| Referral registrations per other registration | 25% | 35% | Last edition 14.3% with no real mechanic |
| Walk-ins | 200 | 350 | Last edition 125 with no walk-in effort |
| Waitlist recovered | 44 | 70 | Half (base) or ~80% (stretch) of last edition's 88 waitlisted |
| Confirm-rate lift | 0 | +2 pts | Stretch only |
| Venue capacity | 3,000 / day | 3,000 / day | Assumption, to confirm with the venue |
| Day-1 share of uniques | 70% | 70% | Last edition: 1,430 / 2,050 = 70% |

### Budget allocation (₹)
| | Last | Base | Stretch |
|---|---|---|---|
| College Partnerships | 31,000 | 70,000 | 80,000 |
| Student Referrals (squads) | 19,000 | 45,000 | 50,000 |
| Campus Ambassadors | 42,000 | 50,000 | 50,000 |
| Organic Search | 14,000 | 15,000 | 15,000 |
| Community Groups | 16,000 | 25,000 | 25,000 |
| Paid Social | 93,000 | 40,000 | 40,000 |
| Creator Partners | 59,000 | 15,000 | 15,000 |
| Show-up ops (reminders, QR) | 0 | 25,000 | 25,000 |
| Reserve for winners | 0 | 15,000 | 0 |
| **Total** | **2,74,000** | **3,00,000** | **3,00,000** |

### Base case by channel
| Channel | Spend | Regs | Confirm | Came of confirmed | Visitors | ₹ / visitor |
|---|---|---|---|---|---|---|
| College Partnerships | 70,000 | 796 | 93% | 94% | 697 | 100 |
| Campus Ambassadors | 50,000 | 587 | 92% | 86% | 467 | 107 |
| Student Referrals | 45,000 | 640 | 91% | 90% | 524 | 86 |
| Organic Search | 15,000 | 262 | 90% | 90% | 213 | 70 |
| Community Groups | 25,000 | 273 | 93% | 92% | 233 | 107 |
| Paid Social | 40,000 | 377 | 85% | 69% | 223 | 179 |
| Creator Partners | 15,000 | 134 | 83% | 71% | 79 | 191 |
| Squad loop (no media cost) | – | 260 | | | 214 | |
| Walk-ins + waitlist | – | | | | 244 | |
| **Total** | **3,00,000** | **3,330** | | | **2,893** | **104** |

### The waterfall: one bet at a time, so nothing is double counted
| Step | Visitors | Change |
|---|---|---|
| Last edition (₹2.74L) | 2,050 | |
| Same channel mix, scaled to ₹3L | 2,176 | +126 |
| Squad referrals (spend ₹21k → ₹45k + loop) | | +424 |
| College club alliance (₹34k → ₹70k) | | +271 |
| Show-up rescue (no-show cut + waitlist) | | +169 |
| Ambassador 2.0 + walk-in capture | | +100 |
| Community + organic | | +47 |
| Paid Social + Creators cut (₹1.66L → ₹55k) | | −293 |
| **Base** | **2,893** | |
| **Stretch** (assumption column above) | **3,675** | |

### Funnel: base / stretch / last
| Stage | Base | Stretch | Last |
|---|---|---|---|
| Reach (platform-reported, not unique) | 6.46 L | 6.99 L | 6.66 L |
| Identified leads | 3,983 | 4,587 | 3,500 |
| Registrations | 3,330 | 3,864 | 2,800 |
| Confirmed | 3,030 | 3,601 | 2,500 |
| Came, of confirmed | 87% | 90% | 77% |
| Walk-ins + waitlist | 244 | 420 | 125 |
| **Verified attendees** | **2,893** | **3,675** | **2,050** |
| Cost per registration | ₹90 | ₹78 | ₹98 |
| Cost per attendee (CAC) | ₹104 | ₹82 | ₹134 |

**Capacity check:** day-1 load ≈ 70% of uniques, which is 2,025 (base) and 2,573 (stretch) against an assumed 3,000 a day. Capacity starts to bind at ~4,300 unique attendees. Past that, the plan should cap registrations rather than spend more.

You can change any of these assumptions live on the app's **Next edition plan** page. Its channel rates are recomputed from the app's current data, so if the reviewer changes the source data, the plan moves with it.

---

## 5. Prioritisation framework

**Score = expected extra attendees × confidence**, with cost per extra attendee as the tie-breaker. Confidence reflects the kind of evidence behind the estimate: our own data (high) > an outside benchmark (medium) > pure assumption (low).

| Rank | Bet | Extra attendees | Confidence | Weighted | Budget | Call |
|---|---|---|---|---|---|---|
| 1 | Squad referrals (reward only on friends' verified check-in) | +424 | 0.6 | 254 | ₹45k | Double down |
| 2 | College club alliance (60 colleges, group registration, competitions) | +271 | 0.75 | 203 | ₹70k | Double down |
| 3 | Show-up rescue (reminders, confirm-or-release, QR, waitlist) | +169 | 0.85 | 144 | ₹25k | Double down |
| 4 | Ambassador 2.0 (pay per verified attendee, gate fix) + walk-ins | +100 | 0.6 | 60 | ₹50k | Invest, fix first |
| 5 | Paid social → retargeting; creators → micro-creators paid per registration | −293 (frees ~₹1.1L) | high | – | ₹55k | Deprioritise |

**Overlaps and dependencies:** bets 1 and 2 overlap (friends at the same college), so squad rewards count only friends from outside the inviter's club. Bet 3 multiplies everything else, which is why it's applied after the channel bets in the waterfall. Bet 5 is the funding source for 1–3.

**Rejected:** celebrity or mega-creator posts (creators were the worst channel, at ₹337 per attendee and 50% show-up), "register to win" giveaways (more low-intent sign-ups, so more no-shows), hoardings (no attribution before the fest).
**Parked:** a ₹99 refundable deposit (paid events have ~17% no-shows vs ~28% for free ones, per PheedLoop, but it adds friction, so it's a week-6 test on one channel), and sponsor-funded reach (upside only).

### Thresholds (also built into the app's decision rules)
| Bet | Leading signal | Scale | Change | Stop |
|---|---|---|---|---|
| Squads | referral regs per 100 other regs, week 5 | ≥ 20 | 15–20 | < 15 |
| College clubs | regs per pilot college, week 3 | ≥ 15 and ≤ ₹90 per reg | 8–15 | < 8 |
| Show-up rescue | T-5 reply rate; no-show vs 10% holdout | reply ≥ 60% | 35–60% | opt-outs > 3% per message |
| Ambassadors | cost vs blended; gate issues | ≤ 0.8× | > 1.2× or gate > 5% | ≥ 1.8× |
| Paid + creators | cost per expected attendee after ₹15k | ≤ blended | – | ≥ 1.8× blended or opt-out > 10% |

---

## 6. The product

One page app with seven views. Every number comes from `engine.js`, which reads the raw tables and applies the rules in section 2 at the chosen snapshot date.

| View | What it's for |
|---|---|
| **Overview** | Targets vs actuals, spend vs budget, projection to fest day (pre-event), funnel, registrations vs pace, today's campaign calls, open work |
| **Campaigns** | Per-campaign funnel, rates, costs, Scale / Keep / Fix / Cut with reasons. Click a row to edit status, planned budget, owner and notes, log daily marketing, add tasks, and see the weekly trend |
| **Diagnose** | Where people drop out, the weakest stage per campaign, spend vs attendees, week-on-week registrations, engagement signals |
| **Decide** | Budget what-if (with diminishing returns) that turns into tasks in one click; the decision rules and assumptions are editable |
| **Tasks** | Kanban (to do / in progress / blocked / done) with owners, due dates, campaign links and priority; overdue is relative to the snapshot date |
| **Next edition plan** | The strategy model from section 4, live and editable |
| **Data** | Data-quality report, add a target version, import CSV (append/update or replace a table), copy/restore all changes, reset, change log, record browser |

**The snapshot date control** (top bar) moves the whole app, AI included, to any day between 15 Jan and 20 Apr 2025. Before the fest, visitor numbers are projections and are labelled as such.

**Persistence.** The source data is never edited in place. Your changes (rows added or edited, tasks, plans, targets) sit on top as a small layer, so "Reset" always gets you back to the original.
- Hosted in Claude: saved to the artifact's shared database, so the whole team sees the same state, and teammates' changes appear live. A copy is also kept in the browser.
- Standalone: saved in the browser's localStorage. Use "Copy all changes" / "Restore" on the Data page to move state between machines.
- Undo covers the last 25 changes.

### The AI growth analyst
It isn't a chatbot with canned answers. On every question the model calls tools that run the same engine on the current data and the current snapshot date:

| Tool | Purpose |
|---|---|
| `get_overview` | Goals in force, actuals, % of goal, budget, status mix, attendance, projection |
| `get_campaigns` | Per-campaign funnel, costs, verdict, weakest stage |
| `get_time_series` | Daily or weekly series for 11 metrics (spend, registrations, opt-outs, verified admissions…) |
| `query_records` | Flexible filter / group-by / count / distinct / sum on any table, so it can handle unexpected questions |
| `simulate_budget` | What-if budget moves, with the assumption stated |
| `get_data_quality` | Cleaning rules and **what the data doesn't contain**, which it uses to say "can't answer" |
| `list_tasks` | Tasks with overdue flags |
| `propose_task`, `propose_task_update`, `propose_campaign_update` | Draft a change as a card; **nothing changes until a person clicks Confirm** |
| `calculate` | Exact arithmetic for any ratio or percentage it reports |

The system prompt forces it to: never state a number it didn't get from a tool; say what each number means; label assumptions; say plainly when the data can't answer (age, colleges, revenue, capacity, reasons for behaviour, dates outside range); treat attribution as association, not cause; and keep answers short. Each answer has a "Data checked" panel with the raw tool calls and results, so you can verify it.

**Which model runs it:**
1. Inside Claude (the hosted link): Claude, through the artifact's `sample` capability. No key needed.
2. Deployed on Vercel with `GEMINI_API_KEY` set: Gemini via `api/chat.js`, which keeps the key on the server.
3. Standalone with no server: paste a free Gemini key in **Analyst → Settings** (it stays in that browser).
4. Nothing available: an offline, rule-based analyst that runs the same tools for common questions (status, a named campaign, rankings, drop-offs, budget, tasks, data gaps). It refuses anything it can't map rather than guessing.

### A complete insight-to-action workflow (the demo)
1. Set the date to **15 Mar** ("Plan revised"). The Overview shows ~1,521 projected visitors against 2,200, with 60.7 registrations a day needed against 29.9 actual.
2. Ask the analyst: *"Which campaign should we cut and where should the money go?"* It pulls `get_campaigns` (Creator Partners is Cut at 2.1× the blended cost), then runs `simulate_budget`.
3. Follow up: *"Do it for ₹20k and make a task for Nisha."* It drafts a `propose_campaign_update` and a `propose_task` as cards.
4. Click **Confirm**. The task appears on the board (tagged AI), the campaign plan changes, and the verdicts update.
5. Ask *"How many attendees were aged 18–21?"* It says the data has no age field and offers what it can answer instead.

---

## 7. Setup

**Hosted:** open the link. To share it with reviewers, use Share on the artifact page. Viewers who aren't signed in to Claude still get the full dashboard; their AI falls back to the offline analyst, and their edits stay in their own browser.

**Vercel (recommended for a public link with an AI model):**
1. Put this folder in a GitHub repo and import it into Vercel (framework preset: Other, no build command).
2. Add environment variable `GEMINI_API_KEY` (free from aistudio.google.com). Optionally set `GEMINI_MODEL` (default `gemini-flash-latest`).
3. Deploy. The analyst detects `/api/chat` automatically.

**Local:**
```bash
GEMINI_API_KEY=your_key node serve.mjs     # or without a key: node serve.mjs
# open http://localhost:8080
```
(Opening `index.html` straight from disk won't work, because browsers block `fetch('data.json')` on `file://`.)

**Changing the data for testing:** use **Data → Import a CSV** with the original CSV column names (append/update by ID, or replace a whole table), **Log daily marketing**, edit campaign plans, or add a target version. Everything, including the AI's answers, recomputes immediately.

**Files**
| File | What it is |
|---|---|
| `index.html` | Layout and styles |
| `engine.js` | Analytics engine (pure functions; runs in Node too) |
| `app.js` | Views, management tools, persistence, AI analyst |
| `data.json` | The original attendee dataset, packed as columns, **duplicates kept** so the engine's de-duplication is real |
| `api/chat.js` | Vercel function: Gemini relay that keeps the key server-side |
| `serve.mjs` | Local static server + the same relay |

---

## 8. Testing I did
- **Engine vs independent Python:** every headline and per-campaign number (people, registrations, statuses, visitors, spend, costs, day split, both-days count) matches pandas exactly.
- **Snapshot integrity:** at 20 Mar the app counts 1,778 registrations, ₹2,12,000 spend and 0 visitors (pre-event), and uses the revised targets (in force from 15 Mar).
- **Tool layer:** all 11 tools exercised from a headless browser, including edge cases: an out-of-range date returns "Data only covers 2025-01-15 to 2025-04-20"; an unknown campaign ("TikTok") returns the list of real campaigns; negative-spend filters return the 4 credit rows.
- **Workflow:** an AI-drafted task and campaign pause were applied only after Confirm; the campaign's verdict changed to "Paused"; the task count went 12 → 13.
- **Persistence:** logged ₹10,000 of spend, saw the total move from ₹2,74,000 to ₹2,84,000, reloaded, and it was still there; Undo reverted it.
- **Layout:** desktop at 1440px and phone at 390px (no horizontal overflow).

## 9. Tools used
- Claude (Anthropic) as my pair for analysis, code and writing; I checked the numbers myself against the data.
- Python + pandas to explore the data and build the model; Node.js to test the engine; Playwright + headless Chrome to test the UI and render the PDF.
- No frameworks or chart libraries: plain HTML/CSS/JS with hand-drawn SVG charts. Font: Schibsted Grotesk (Google Fonts, OFL).
- AI models: Claude via the artifact `sample` capability (hosted), Gemini API (standalone). Both run the same tool definitions.
- Hosting: Claude artifacts; Vercel-ready for the standalone copy.

## 10. Known limitations (being honest)
- **The model's levers are assumptions.** The channel rates are real, but the diminishing-returns factor, referral uplift, no-show cut and walk-ins are not observed. They're labelled everywhere and editable in the app.
- **Last edition's city is unknown** (the event is fictional). I'm assuming its channel behaviour carries over to Bengaluru.
- **Pool sizes are rough:** 433 is a state average enrolment and "3 friends per registrant" is a guess. Only the *share of each pool* we need matters for plausibility, and those shares are small (3–10%).
- **Attribution is first-touch** (the recorded acquisition source). It isn't causal; a referral might have happened anyway.
- **Projection before the fest** uses a flat 14-day run-rate and a 72% show-up assumption (the free-event median). In the real data, show-up was 77% and registrations rose late, so the 15 March projection was pessimistic, but it was right about the gap.
- **The budget what-if** assumes each campaign keeps its own cost curve; it can't model a brand-new channel with no history, and it says so.
- **Task status is current, not historical.** Moving the snapshot date doesn't rewind tasks. The seed tasks and planned budgets are simulated (labelled in the app).
- **Shared saving** needs viewers signed in to Claude with edit access; everyone else saves to their own browser. An imported "replace table" CSV is kept only in the browser that imported it (size limits).
- **The offline analyst is narrow** by design. Open-ended questions need Claude or Gemini.
- Gemini model names change often; set `GEMINI_MODEL` if the default alias stops working.

## 11. Sources
- CampusFest 2025 Attendee Dataset (provided; fictional)
- AISHE 2021-22, Ministry of Education: Bengaluru Urban 1,106 colleges (reported by Deccan Herald, Free Press Journal, Statista)
- AISHE 2023-24: Karnataka average college enrolment 433 (Deccan Herald)
- Asianet Newsable, "Bengaluru's 3 lakh college students require accommodation" (6.6 lakh college students)
- PheedLoop Event Data Lab Report #05: median no-show ~28% free vs ~17% paid events
- Ticket Fairy, No-Show & Walk-Up Rate Estimator: a T-72h reminder reduces free-event no-shows by 15–30%
