# carshare-nevo — Architecture

Status: DRAFT v0.3 (2026-09-06) — reconciled per CLAUDE.md "Consistency decisions (2026-09-06)"; one-way/relay model, car location, `edit_ride`, the two Sadran cron events and per-ride `overflow_allowed` folded in. Updated 2026-09-11: production host is the Cloudflare Worker `carsiddur` (was Vercel), CI deploys nothing (migrations/functions are manual), no keep-alive workflow exists (`docs/REFACTOR_PLAN_2026-09-11.md` A3).
Derives from: `docs/REQUIREMENTS.md` v0.3 (source of truth). Details of tables, columns and RLS policies live in `DATA_MODEL.md`; solver algorithms and rule types in `SOLVER.md`; screens and interaction flows in `UX_FLOWS.md`. This document describes how the pieces fit, where each rule is enforced, and why the stack was chosen.

---

## 1. System context

carshare-nevo is a single-page Hebrew PWA talking directly to one Supabase project. There is no custom server. The only outbound integrations are Google (sign-in), the browser push services (web push) and WhatsApp click-to-chat links opened on the Sadran's phone.

```mermaid
flowchart LR
  member([Member<br/>phone PWA])
  sadran([Sadran<br/>tablet / phone])
  admin([Admin])

  subgraph cf["Cloudflare Worker (carsiddur)"]
    spa[SPA + service worker<br/>Vite / React / TS]
  end

  subgraph supabase[Supabase Free]
    auth[Supabase Auth<br/>Google provider]
    pg[(Postgres<br/>RLS, triggers, pg_cron, pg_net)]
    edge[Edge Functions<br/>Deno]
  end

  google[Google OAuth]
  pushsvc[Browser push services<br/>FCM / APNs / Mozilla]
  wa[WhatsApp app<br/>wa.me links]

  member & sadran & admin --> spa
  spa -- anon key + user JWT --> auth
  spa -- PostgREST / RPC --> pg
  spa -- fetch --> edge
  auth <--> google
  pg -- pg_net HTTP --> edge
  edge -- service role --> pg
  edge -- web-push VAPID --> pushsvc --> spa
  sadran -- one tap --> wa
```

Boundaries that matter:

- The browser only ever holds the **anon (publishable) key** and the user's JWT. Everything it can read or write is bounded by Row Level Security.
- The **service-role key** exists only inside Edge Functions and Postgres (Vault). It is never in `VITE_*` variables.
- WhatsApp is not integrated; the app only builds `wa.me/<phone>?text=...` URLs.

---

## 2. Supabase in 10 sentences

Supabase is a hosted backend built around a real PostgreSQL database; you get the database plus a set of services around it, all managed for you. **Postgres** is where all application data lives: members, cars, requests, rides, proposals, policies, the audit log. **Auth** handles sign-in; we enable only the Google provider, and each Google account becomes a row in `auth.users` that our own `profiles` table points to. **Row Level Security (RLS)** is a Postgres feature that attaches a "who may see or change this row" rule to every table, so the database itself refuses a member reading another department's draft even if the UI had a bug. Supabase exposes the database over HTTPS automatically (PostgREST), which is what the React app calls with the user's login token; RLS evaluates that token. **Edge Functions** are small server-side TypeScript programs (Deno) for things the browser must not do, such as sending web-push messages with the private VAPID key or verifying a deep-link token. **Storage** is a file bucket service (S3-like); we use it only for optional car-issue photos later. `pg_cron` and `pg_net` are Postgres extensions Supabase enables that let the database run scheduled jobs and make HTTP calls, which is how reminders and proposal expiry run with no extra server. Everything runs identically on a laptop through the Supabase CLI (Docker), so development and tests never touch production. It fits this project because the whole backend is "a database with rules plus a few functions", the free tier covers a kibbutz-sized user base, and there is no server to patch or pay for.

---

## 3. Containers and components

```mermaid
flowchart TB
  subgraph browser[Browser / PWA]
    ui[Pages + features<br/>shadcn/ui, RTL, he.ts]
    query[TanStack Query<br/>cache, mutations, invalidation]
    solver[src/solver<br/>pure TS, no DOM/Supabase]
    sbclient[supabase-js client<br/>typed via types.ts]
    sw[Service worker<br/>vite-plugin-pwa + push handlers]
    ui --> query --> sbclient
    ui --> solver
    sw -. notificationclick .-> ui
  end

  subgraph db[Postgres]
    tables[Tables + RLS]
    fns[SQL functions / RPC<br/>SECURITY DEFINER where needed]
    trg[Triggers<br/>audit, versioning, state guards]
    cron[pg_cron tick every 15 min]
    outbox[notifications + push_outbox]
    tables --- trg
    fns --> tables
    cron --> fns
    trg --> outbox
  end

  subgraph edgefns[Edge Functions]
    pushd[push-dispatch]
    answer[answer-proposal]
    solvefn[solve<br/>same solver bundle]
    cancel[on-ride-cancelled<br/>freed-slot matching]
  end

  sbclient -- REST/RPC --> tables
  sbclient -- REST/RPC --> fns
  sbclient --> answer
  sbclient --> solvefn
  outbox -- pg_net --> pushd
  trg -- pg_net --> cancel
  pushd --> sw
```

Component responsibilities:

| Component | Responsibility |
|---|---|
| `src/features/*` | One folder per business area (requests, board, proposals, fleet, admin, inbox); each owns its queries, mutations, forms and components. |
| `src/solver` | Deterministic scheduling: feasibility (seat configs, luggage, maintenance, turnaround), policy scoring, merge detection, ranked suggestions, freed-slot candidate matching. Pure functions over plain data; see `SOLVER.md`. |
| SQL functions (RPC) | Multi-row transactions that must be atomic and authorized server-side (full list in `DATA_MODEL.md` §6 step 16): `submit_request` (the only write path for requests; creates the merge proposal directly to the owner when `join_ride_id` points at a temporary car), `withdraw_request` (since 2026-09-16, REQ §13.90, also withdraws every pending proposal of the request or one it is a party to, and lets `waitlist_group_membership_sync()` auto-resolve a contested group left with one open member), `apply_solver_result` (since 2026-09-16 also withdraws/detaches proposals referencing a ride it is about to delete, so a full re-solve never fails on the FK), `edit_ride` (the Sadran's create/move/reassign/pin/driver/`overflow_allowed`/`overnight_ack` path for one ride, including assigning a volunteer to a chauffeur ride), `create_proposal`, `send_proposal`, `answer_proposal`, `record_proposal_answer`, `apply_proposal`, `publish_siddur`, `cancel_ride`, `resolve_freed_offer`, `claim_freed_slot`, `approve_claim`; `submit_series_request`/`place_series`/`move_series` for multi-day bookings (REQ §13.77). Every ride-writing RPC (`apply_solver_result`, `edit_ride`, `apply_proposal`, `try_auto_approve` inside `submit_request`, `resolve_freed_offer`, `approve_claim`) ends with `assert_car_chain()` — the car-location invariant of REQUIREMENTS §13.57 is enforced procedurally, not by a constraint (`DATA_MODEL.md` §5 #17). |
| Triggers | Audit log on every state change; `version` bump on rides/requests/proposals; state-transition guards; block illegal transitions (e.g. solver output touching pinned rides). Notifications are enqueued by `enqueue_notification()` from RPCs, triggers and the tick. |
| `push-dispatch` | Drains `push_outbox` (called by pg_net on insert and by `drain_push_outbox()` in the tick), sends via `web-push`, marks rows sent/failed, prunes dead subscriptions (404/410). |
| `answer-proposal` | Verifies the deep-link token (hash lookup, expiry, status) — **no session required** — and calls `answer_proposal(token, accept, note, via => 'token')`; when a JWT is also present it is verified and `via => 'session'` is recorded instead. |
| `ask` | "Ask in words" (REQ item 258): one chat turn. Verifies the JWT, reads the member's context as the member (`ask_context()`, refused unless the admin opted them in; request ids become `RIDE_n` refs, never a note to the Sadran), opens/continues the conversation and enforces the limits (`ask_begin_turn`, service role), calls Gemini (structured JSON, key and model as secrets `GEMINI_API_KEY` / `ASK_MODEL`; an overloaded / down model is tried once more after 1 s, then the fallback model `ASK_FALLBACK_MODEL`, default `gemini-3.1-flash-lite` — each failed attempt kept as a `model_failed:<model>:<code>[:<status>]` flag on the turn, owner 2026-12-05), checks and completes the answer (`_shared/askNormalize.ts`), records the turn (`ask_record_turn`, also failed ones) and returns `{conversation_id, turn_id, draft, refs}`. Writes nothing in the siddur. |
| `ask-fix` | AI3 "סוכן חכם" asked in the app (REQ item 288 f). Verifies the JWT and does everything as the Sadran (anon client with their token, `x-app-surface: board`): reads the week (`ask_plan_context`, refused unless they manage the week and the admin opted them in), sends AI3's prompt (`_shared/askFix.ts`) to Gemini (`ASK_FIX_MODEL`, default `gemini-3.8-flash`; fallback `ASK_FIX_FALLBACK_MODEL`, default `gemini-3.5-flash` — not the chat's models, so not its quota; a model named `openrouter:<model id>` runs on OpenRouter's chat-completions API with `OPENROUTER_API_KEY`, same tool and loop — owner 2026-12-11, cheaper or free models) with one tool, `check_plan`: the model's steps go through our plan checks (`normalizePlan` → ids) and `ask_plan_run(apply = false)`, and the model hears back refusals (codes) and the waiting count. At most 5 tool rounds / 8 checks, a forced answer when time runs short (110 s budget; a model that still calls is told "answer now", twice at most). Logs the run (`ask_fix_log`, also failed ones) and returns `{run_id, answer, week, model, checks}`; the board checks the answer as a pasted one. Writes nothing in the siddur. |
| `solve` | Optional server-side run of the same solver bundle (used by "auto-solve remaining" from a slow device, and by tests). |
| `on-ride-cancelled` | Reads the whole ranking input in one call (`freed_slot_rank_input(offer)`, FC1 REQ item 231 — the browser's "what will this change cause" line ranks the same JSON with the same `runFreedSlot()`, after `freed_car_preview` tried the action and rolled it back), i.e. the hard-filtered candidates (`freed_slot_candidates()`), ranks them with the solver's `matchFreedSlot(input, { priorityRequestIds })` (the open contested group's requests from `freed_slot_priority_requests()` go first and the offer is held for the group, REQ §13.101 i; car luggage capacity from `large_trunk`; the offer window is the car's whole free gap, REQ §13.102 b), calls `resolve_freed_offer()` (places only the legs a request is missing through `place_freed_slot_request()`; no duplicate-leg crash, R2B3) which assigns, opens a contest or closes the offer, and notifies. |

---

## 4. Repository layout

```
carshare-nevo/
├─ src/
│  ├─ app/                  Router (route *patterns*), `routes.ts` (the matching path *builders* — `paths.sadran.board(...)`, `paths.siddur(...)`, etc.; hand-built `` `/sadran/${dept}/${week}/board` `` template strings are forbidden outside it, REFACTOR_BACKLOG §6), providers (Query, Auth, Theme, RTL dir), layout shell, route guards, `ErrorScreen` (single `errorElement` wrapping every route, UX_FLOWS.md §2.3)
│  ├─ pages/                Route-level components only; compose features, no business logic
│  ├─ components/           Shared UI: shadcn/ui primitives (ui/), week grid, time pickers, empty states
│  ├─ features/
│  │  ├─ auth/              Google sign-in, allow-list wait page, profile completion (phone required)
│  │  ├─ requests/          Request form (zod schema), my requests, edit/withdraw/cancel
│  │  ├─ siddur/            Published siddur views (member), version diff
│  │  ├─ board/             Sadran board: grid, drag/resize, pin, merge, unmet list, summary, undo
│  │  ├─ proposals/         Proposal composer, WhatsApp text builder, /p/<token> answer screen
│  │  ├─ live/              Post-publish: cancel, freed-slot claim, Sadran approve
│  │  ├─ fleet/             Cars, seat configurations, maintenance blocks, temporary cars, issues
│  │  ├─ admin/             Departments, members, roster, destinations, ride types, policies editor, templates
│  │  └─ inbox/             In-app notifications, read state, mute categories, push opt-in
│  ├─ solver/               Pure TS package: types, feasibility, scoring, merge detection, suggestions, freed-slot
│  │  └─ rules/             One file per priority rule type (rideType, distance, publicTransport, peopleServed, fairness, submissionTime, flexibilityOffered, manualBoost — SOLVER.md §4.3)
│  ├─ i18n/                 he.ts (all UI strings, Hebrew), formatting helpers; second language is a new file
│  ├─ integrations/supabase/ client.ts, types.ts (generated by `supabase gen types`)
│  ├─ lib/                  Pure helpers: time (Asia/Jerusalem — `formatTime`, `dateKey`, `weekdayIndex`; the weekday *label* is `weekdayLabel` in `lib/dayLabels.ts` so `time.ts` itself stays free of `src/i18n` imports; hand-written `formatInTimeZone(x, TZ, "yyyy-MM-dd"/"HH:mm"/"i")` is forbidden outside these two files), week math, push, deep-link, whatsapp url
│  ├─ hooks/                Cross-feature hooks (useSession, useRole, useDepartment, useRealtimeBoard)
│  └─ types/                Domain types shared by UI and solver adapters (not DB row types)
├─ supabase/
│  ├─ migrations/           Hand-written SQL, `YYYYMMDDHHMMSS_short_name.sql` (DATA_MODEL §6): schema, RLS, functions, triggers, cron
│  ├─ functions/            Edge Functions (Deno): push-dispatch, answer-proposal, solve, on-ride-cancelled, _shared/
│  ├─ seed.sql              Supabase CLI default seed: catalogs, templates, settings + demo data (DATA_MODEL §6)
│  ├─ tests/                rls_spec.sql and SQL tests
│  └─ config.toml           Local stack config, per-function verify_jwt
├─ e2e/                     Playwright specs for the four flows in REQUIREMENTS §11
├─ docs/                    REQUIREMENTS, ARCHITECTURE, DATA_MODEL, SOLVER, UX_FLOWS
├─ .claude/
│  ├─ agents/               Reviewer / migration / solver agents
│  └─ skills/               add-priority-rule, add-request-field, add-notification-event, add-migration
├─ scripts/                 bundle-solver (esbuild → supabase/functions/_shared/solver.js), gen-types
└─ vite.config.ts, tailwind.config.ts, tsconfig*.json, playwright.config.ts, vitest.config.ts
```

Conventions carried over from the reference app: `@/` alias to `src/`, `@vitejs/plugin-react-swc`, Tailwind with HSL CSS variables and `tailwindcss-animate`, shadcn `components.json`. Deliberately changed: `strict: true`, `noUnusedLocals`, `noImplicitAny` on (the reference app disabled all three); no Lovable tagger; `sw.js` is generated by `vite-plugin-pwa` (`injectManifest` strategy so the push handlers are ours).

The solver is consumed by Edge Functions through a build step: `scripts/bundle-solver.ts` compiles `src/solver` into `supabase/functions/_shared/solver.js` (committed, regenerated in CI). Supabase deploys only files under `supabase/functions`, so relative imports into `src/` are not possible.

---

## 5. State machines

### 5.1 Target week (REQUIREMENTS §4)

```mermaid
stateDiagram-v2
  [*] --> upcoming: submit_series_request leg beyond the opening horizon (ensure_upcoming_week)
  [*] --> open: cron tick at window open
  upcoming --> open: cron tick at window open (same instant an ordinary week would have opened)
  open --> solving: cron tick at window close / Sadran closes
  solving --> published: publish_siddur (version 1)
  published --> live: same transaction
  live --> live: re-publish (version n+1)
  live --> archived: end of target week (Sat 23:59; tick after Sun 00:00)
  open --> archived: target week ended unpublished (REQ §13.173 c)
  solving --> archived: target week ended unpublished (REQ §13.173 c)
  archived --> [*]
```

`week_phase` = `upcoming, open, solving, published, live, archived` (DATA_MODEL §2). `upcoming` (REQ §13.77) exists only so a multi-day series leg beyond the department's normal opening horizon has a `weeks` row to attach to and a car to be pinned on ahead of time; it is invisible to members (`is_week_public()` false), closed to ordinary requests (`week_not_open`), and promoted to `open` automatically, never skipped. `archived` weeks are read-only and feed the fairness lookback (default 3 weeks, `lookbackWeeks` param of the fairness policy rule — data, not a department setting, REQ §13.18).

### 5.2 Request (REQUIREMENTS §5.2)

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> submitted: member submits
  submitted --> assigned: solver / Sadran (member drives)
  submitted --> merged: solver / Sadran (member is passenger)
  submitted --> proposed: proposal sent
  submitted --> waitlisted: no car
  submitted --> denied: Sadran denies
  submitted --> external: solved outside app
  proposed --> assigned: proposal accepted + applied
  proposed --> merged: merge accepted by all + applied
  proposed --> denied: deny proposal accepted / recorded
  proposed --> external: external proposal accepted
  proposed --> submitted: declined or expired (falls back to previous status)
  proposed --> waitlisted: declined or expired (falls back to previous status)
  waitlisted --> assigned: freed slot auto-assigned / claim approved
  denied --> assigned: freed slot auto-assigned / claim approved
  assigned --> waitlisted: car to maintenance, no re-fit
  merged --> waitlisted: host ride cancelled, no re-fit
  draft --> withdrawn: member
  submitted --> withdrawn: member (before publish)
  proposed --> withdrawn: member (before publish)
  waitlisted --> withdrawn: member
  assigned --> cancelled: member (after publish, frees ride)
  merged --> cancelled: member (after publish, frees seat)
  withdrawn --> [*]
  cancelled --> [*]
  external --> [*]
```

"Falls back to previous status" is implemented by storing `proposals.previous_status` when a proposal is sent. Edits after solving started go through `submit_request`, which bumps `requests.version`, sets `changed_since_solve = true` and leaves the full before/after image in `audit_log` (there is no separate versions table).

### 5.3 Proposal (REQUIREMENTS §7.3)

```mermaid
stateDiagram-v2
  [*] --> draft: Sadran composes
  draft --> sent: Sadran taps "send" (wa.me opened, push queued, token issued)
  sent --> accepted: member accepts via /p/token, or Sadran records answer
  sent --> declined: member declines / Sadran records
  sent --> expired: its day is published or has passed (Asia/Jerusalem) — no timer (2026-09-10)
  draft --> withdrawn: Sadran withdraws, or its week is archived (O28-4)
  sent --> withdrawn: Sadran withdraws (link kept: says "withdrawn"; offer leaves the inbox)
  accepted --> applied: apply_proposal (merge: only when every party accepted)
  declined --> [*]
  expired --> [*]
  withdrawn --> [*]
  applied --> [*]
```

A merge proposal is one `proposals` row with one `proposal_parties` row per affected member; the proposal reaches `accepted` only when the last party accepts, and any decline moves it to `declined`.

### 5.4 Ride

Requirements do not enumerate ride states; the minimal set (`ride_status` in DATA_MODEL §2) is:

```mermaid
stateDiagram-v2
  [*] --> draft: solver output / Sadran / applied proposal
  draft --> draft: edit (version++), pin/unpin
  draft --> confirmed: publish_siddur snapshots into siddur_versions
  [*] --> confirmed: try_auto_approve in a live week
  confirmed --> confirmed: edit by Sadran (version++, diff notified)
  confirmed --> flagged: car maintenance block overlaps
  flagged --> confirmed: Sadran re-solves / reassigns
  confirmed --> cancelled: driver cancels (triggers freed-slot flow)
  cancelled --> [*]
```

A solver re-run deletes unpinned `draft` rides outright (inside `apply_solver_result`), so there is no "removed" state.

Rides also carry boolean `pinned` (manual edits, applied proposals, temporary-car owner rides) which the solver treats as immovable.

---

## 6. Key sequences

### 6.1 Submit request (Open phase)

```mermaid
sequenceDiagram
  actor M as Member
  participant UI as Request form (zod)
  participant DB as Postgres (RLS + RPC)
  M->>UI: fill destination, times, passengers, flexibility
  UI->>UI: validate (return > departure, in target week, 15-min grid)
  UI->>DB: rpc submit_request(payload)
  DB->>DB: check week phase, seat-fit warning, duplicate-overlap warning
  DB->>DB: insert request (submitted) + audit row
  DB-->>UI: {request_id, warnings[]}
  UI-->>M: confirmation + warnings (Hebrew)
```

`submit_request(payload jsonb)` is the **only** way a request row is created or edited — there are no direct INSERT/UPDATE policies on `requests` (DATA_MODEL §3.6, §4.3). It validates §5.3, computes `is_late` (window closed but not published), returns non-blocking warnings, bumps `version` and sets `changed_since_solve` on edits after solving started, writes the audit row, and if the week is already `live` calls `try_auto_approve()` (see 6.4). Members read their own requests directly under RLS.

### 6.2 Solve → proposal via WhatsApp → accept via deep link → publish

```mermaid
sequenceDiagram
  actor S as Sadran
  participant B as Board (browser)
  participant SOL as src/solver
  participant DB as Postgres
  participant EF as answer-proposal (Edge)
  participant WA as WhatsApp
  actor M as Member

  S->>B: run solver
  B->>DB: load requests, cars, blocks, pinned rides, policy
  B->>SOL: solve(input)
  SOL-->>B: draft siddur + unmet suggestions + reasons
  B->>DB: rpc apply_solver_result(run_id, rides, statuses)
  Note over DB: single transaction, replaces unpinned draft rides,<br/>records policy_version, never touches pinned
  S->>B: pick suggestion "shift 07:00→07:30" for request R
  B->>DB: insert proposal (draft) → rpc send_proposal
  DB->>DB: state sent, token issued, request→proposed, push queued
  DB-->>B: wa.me URL + Hebrew text + /p/<token>
  B->>WA: open wa.me link (Sadran taps send)
  WA-->>M: message with deep link
  M->>B: opens /p/<token> (no sign-in needed; full UI if a session exists)
  B->>EF: POST /answer-proposal {token, answer, note?}
  EF->>EF: sha256(token) → proposal party; check status = sent and (expires_at is null or now < expires_at) — no timer any more (2026-09-10), expires_at is normally null
  EF->>DB: rpc answer_proposal(token, accept, note, via => 'token') (service role)
  DB->>DB: party response recorded; when all accepted → apply_proposal: ride created/updated (pinned), request→assigned, Sadran notified (proposal_answered)
  EF-->>B: result
  S->>B: publish
  B->>DB: rpc publish_siddur(dept, week)
  DB->>DB: freeze siddur_version n, week→live, outcome notifications per member
```

### 6.3 Cancel → freed-slot offer → claim → Sadran approve (REQUIREMENTS §8 row 1)

```mermaid
sequenceDiagram
  actor D as Driver
  participant UI as App
  participant DB as Postgres
  participant EF as on-ride-cancelled (Edge)
  actor C as Candidates
  actor S as Sadran

  D->>UI: cancel my ride
  UI->>DB: rpc cancel_ride(ride_id, expected_version)
  DB->>DB: ride→cancelled, request→cancelled, audit, freed_slot_offers row (open)
  DB->>EF: pg_net POST {offer_id}
  EF->>DB: freed_slot_candidates(offer_id): waitlisted+denied, same dept, window overlap, seats fit, not opted out
  EF->>EF: solver.matchFreedSlot(): timeline fit incl. flexibility, ranked by policy
  EF->>DB: rpc resolve_freed_offer(offer_id, ranked_candidates)
  alt exactly one candidate
    DB->>DB: ride created, request→assigned, offer→auto_assigned
    DB-->>C: push freed_slot_auto "you got a car"
  else several candidates
    DB->>DB: offer→pending_approval, freed_slot_claims (offered) per candidate
    DB-->>C: push freed_slot "slot freed, tap to claim"
    DB-->>S: push claim_contested "N candidates, approve one"
    C->>DB: rpc claim_freed_slot(offer_id)
    S->>DB: rpc approve_claim(offer_id, request_id)
    DB->>DB: ride created, winner claim_approved, others claim_declined
  else none
    DB->>DB: offer→closed (slot simply shows free on the board)
  end
```

### 6.4 New request after publish → auto-approve (REQUIREMENTS §8 rows 2–3)

```mermaid
sequenceDiagram
  actor M as Member
  participant UI as App
  participant DB as Postgres
  actor S as Sadran
  M->>UI: submit request for live week
  UI->>DB: rpc submit_request(payload)
  DB->>DB: try_auto_approve(): active shared cars free over the exact window (+turnaround), car_fits(passengers)
  alt free car found
    DB->>DB: insert ride (confirmed, pinned), request→assigned
    DB-->>M: notify auto_approved "approved, car X"
    DB-->>S: notify auto_approved (Sadran copy, no action)
  else none
    DB->>DB: request→waitlisted
    DB-->>S: notify waitlisted_request
  end
```

The free-car search here is SQL inside `try_auto_approve()` (`tstzrange` overlap with the exclusion constraint on `rides(car_id, window)` as the final arbiter — it attempts the insert), so two simultaneous submissions cannot both grab the same slot. Seat fitting uses the SQL function `car_fits(car_id, adults, child_seats, boosters)` (DATA_MODEL §5.2), which mirrors the solver's `fits()` and is tested against the same fixtures; auto-approve is SQL-only (`try_auto_approve`, SOLVER.md §5.2) — there is no TypeScript reference implementation. There is no pre-submit "will be approved immediately" preview either: the form shows the outcome as a toast once `submit_request` returns (`toastSubmitOutcome`, `src/features/requests/submitOutcome.ts`).

---

## 7. Where each rule is enforced

Principle: **the database is the last line of defence** (constraints, triggers, RLS, RPC); Edge Functions do what needs secrets or the solver package; the client does instant feedback only.

| Rule (REQUIREMENTS) | Client | Edge Function | Postgres |
|---|---|---|---|
| §5.3 return after departure, inside week, 15-min grid | zod schema, instant | – | CHECK constraints |
| §5.3 seat fit warning, duplicate warning | shown before submit | – | computed in `submit_request`, returned as warnings (never blocks) |
| §13.93 **origins**: a non-driver with no driving companion may only file a drop_off; merges require the same origin, not just a nearby destination | request form restricts trip type when non-driver (O5) | – | `submit_request` raises `non_driver_needs_drop_off` (checked via `eligible_leg_driver()` after companions are written) for any other trip type; `joinable_rides_for_request` filters on exact `origin_id` equality (2026-10-04) |
| §13.93 **Display**: origin → destination shown wherever the origin is not the department home, including notifications | proposal composer / WhatsApp prep build `{{route}}` the same way (`he.route.*`, `src/lib/routeLabel.ts` — ui-dev follow-up) | – | `notification_context()`'s `route`/`origin` vars via `request_route_label()`/`route_label()` and the seeded `text_fragments` table (`route.to`/`route.from_to`); every seeded template's `ל{{destination}}` copy became `{{route}}` (2026-10-04) |
| §5.2 editing after solve bumps version + "changed" flag | – | – | `submit_request` (edit path) when week.phase ≠ open; `bump_version` trigger |
| §5.2 audit every state change | – | – | generic `audit_row()` trigger on requests, rides, proposals, policies, … (DATA_MODEL §3.12) |
| §5 requests written only via RPC | – | – | no INSERT/UPDATE policy on `requests`; `submit_request`, `withdraw_request`, `set_manual_boost` are SECURITY DEFINER |
| §6.4 solver never assigns temporary car to others | solver rule | – | trigger `rides_temp_car_owner_only`: `ride.driver_id = car.owner_id` when car.type = temporary; `rides_temp_car_never_relays` forces `origin_id = destination_id` (its own base, not necessarily home — REQ §13.93, 2026-10-04) |
| §7.1 never override pinned / accepted / temp-owner rides | solver treats as fixed | – | `apply_solver_result` rejects diffs touching pinned rides |
| §7.1 no car double-booking + turnaround buffer (default 30 min) | board conflict highlight | – | `rides_no_overlap_per_car`: EXCLUDE USING gist (car_id WITH =, tstzrange(starts_at, blocked_until) WITH &&); `blocked_until` includes `department_settings.turnaround_minutes` (default 30, REQ §13.10) |
| §5.4/§13.57/§13.93 **car location chain — rewritten 2026-10-04 (REQ §13.93, step O3)**: a leg may start on a car only where the car is; a car stays wherever its last ride left it, across days and weeks | board location badge; week-end-away warning only (no day-end warning, no overnight-ack action — both retired) | – | `assert_car_chain(car, week)` at the end of every ride-writing RPC (`apply_solver_result`, `edit_ride`, `unassign_ride`, `cancel_ride`, `apply_proposal`, `try_auto_approve`, `resolve_freed_offer`, `approve_claim`, `move_series`, `resolve_waitlist_group`); **never raises** (`car_chain_broken`/`car_away_at_day_end` retired) and **never inserts an `auto_relocation` ride** — pre-existing ones from before this step are left untouched. Healing is kept only for `drop_off` legs: an out relay leg to X is fine when the car's next ride the same local day starts at X and moves on (any trip type); otherwise it widens into a standalone chauffeur ride trying two candidates (car at the leg's origin — drop-off wrap; car at its destination — pickup wrap, "pick me up from Harish"), or, if neither is free, detaches the request to unmet (`UNMET_NO_CAR_AT_ORIGIN`). A legacy return/pickup leg widens the same way if the car isn't already at its origin. `pair_one_way_legs()` consolidates `drop_off` legs sharing the same origin (not just the same destination). An explicit `one_way` leg is never widened or paired. `DATA_MODEL.md` §5 #17, §5.3. |
| §5.4/§7.4/§13.93 **day end / overnight acknowledgement — retired 2026-10-04**: there is no more "every shared car home by day end" rule and no overnight acknowledgement; a car legitimately ends any day, or the week, away from its base | board shows a week-end-away warning only, never a block | – | superseded by the row above; `rides.overnight_ack_by/_at` stay as deprecated, unused columns (not dropped). `DATA_MODEL.md` §5 #17, §5.3. |
| §13.77 **multi-day requests**: one linked round-trip request per calendar day sharing `series_id`; same car for every day, nobody else in between, placed all-or-nothing, days in a later week pinned there | request form (multi-day span + >7-day confirmation), board renders one block | – | `submit_series_request()` is the only write path; `place_series()`/`move_series()` are the only writers of series rides and raise `series_car_unavailable` (MDR03); `rides_before_write()` skips the turnaround buffer between two legs of one series; `submit_request`/`edit_ride` refuse to edit a leg (`series_edit_not_supported`, MDR02); withdraw/cancel cascade over the series (`DATA_MODEL.md` §5 #19c/#19d) |
| §5.3/§13.62 rides ending after Saturday are per-ride, no department setting | Sadran sets `overflow_allowed` in the `RideSheet`; members cannot | – | `rides_within_week` trigger allows only when `rides.overflow_allowed`; `requests_within_week` allows a request past Saturday only when `filed_by <> requester_id and can_manage_week()` |
| §7.2 policy version recorded per run | – | – | `solver_runs.policy_version_id` NOT NULL |
| §7.3 merge applied only when all parties accept | – | `answer-proposal` | party roll-up trigger; `apply_proposal` counts parties |
| §13.29 proposal expiry → fall back status, no timer | – | – | `expire_proposals()` (called from `app.tick()` and from the end of `publish_siddur()`) expires a `sent` proposal once its day is published or has passed; `answer_proposal` refuses only when `expires_at` is non-null and past (normally null, so never) |
| §7.3/§13.29/§13.100 b a proposal other than a Sadran `shift`/`merge` cannot be created or sent for an already-published day (`created_via = 'ask_to_join'` reaches the ride owner regardless of phase) | proposal composer/send actions surface the generic error toast | – | `create_proposal`/`send_proposal` both raise `proposal_day_public` (P0001) when `is_day_public(department_id, week_start, request_day)` is true, since `20260910098000_reject_proposals_on_published_day.sql` |
| §7.3 Sadran may record answer on behalf | – | – | `record_proposal_answer` checks `is_sadran(dept, week)`; `answered_via = 'sadran'` |
| §7.3 ask to join a **shared-car** ride → merge proposal | "בקש/י להצטרף" prefills the form | – | `submit_request` stores `join_ride_id`; Sadran converts via `create_proposal(type merge)` |
| §7.3/§13.43 ask to join a **temporary-car** ride → proposal goes straight to the owner | same form; owner answers like any driver | – | `submit_request` creates and sends the `merge` proposal directly to the ride's owner when `join_ride_id` resolves to a `temporary` car; the Sadran only sees it in the proposals list and gets `proposal_answered` — no Sadran action in between |
| §7.5 publish freezes version, notifies changed outcomes only | – | – | `publish_siddur` diffs against previous version |
| §8 cancel → candidates, auto-assign if 1, contest if >1 | – | `on-ride-cancelled` (solver `matchFreedSlot`) | `cancel_ride`, `freed_slot_candidates`, `resolve_freed_offer`, `approve_claim`; exclusion constraint |
| §8 new request on free car → auto-approve | outcome toast via `submitOutcome.ts` (`toastSubmitOutcome`), no pre-submit preview | – | `submit_request` → `try_auto_approve()` in live phase |
| §8 edit assigned ride: same car free → keep, else cancel+new (warn) | warning dialog | – | `submit_request` edit path with version check |
| §8 car → maintenance flags rides, notifies | – | – | trigger `flag_rides_in_maintenance` on `car_maintenance_blocks` INSERT/UPDATE |
| §8 Sadran edits → affected members notified with diff | – | – | trigger on `rides` UPDATE when `confirmed` |
| §9 Sadran alerts unmutable while assigned | mute UI shows the row disabled | – | `enqueue_notification()` ignores `profiles.muted_events` for Sadran-role events when recipient ∈ `sadranim_of(dept, week)` |
| §13.88 one-way rides: no member-chosen car mode; a `does_not_drive` member is never a driver | profile toggle "אני לא נוהג/ת"; no car-mode picker on the request form | – | `submit_request()` defaults an omitted `one_way_car_mode` to `passenger` for a `does_not_drive` requester, `relay` otherwise; `assert_ride_driver()` raises `non_driver_cannot_drive` (P0001) if such a profile is ever `rides.driver_id` or a `ride_requests.role='driver'` row — absolute, no exception |
| §13.75 contested waiting-list groups: publication auto-approves what fits and groups the rest; only a participant or the Sadran resolves a group; only the Sadran cancels one | "בדיון" block + resolution sheet on the siddur/board | – | `publish_siddur()` → `form_waitlist_groups()`; `try_auto_approve()` → `join_waitlist_group()`; `resolve_waitlist_group()` (open member ∨ `can_manage_week`, `p_expected_version`) / `cancel_waitlist_group()` (`can_manage_week`); `waitlist_groups`/`waitlist_group_members` are SELECT-only under RLS; `waitlist_group_membership_sync()` trigger keeps membership honest — since 2026-09-16 (REQ §13.90 extends this) dropping to exactly one open member auto-resolves onto that member immediately (`settle_waitlist_group()`, the mechanics `resolve_waitlist_group()` also uses, "as the system") instead of just dissolving the group |
| §6.6 car care: only an approved dept member reports an issue / logs a fill or wash; only the car's responsible person or an admin edits/reads its history | "דיווח על רכב" form; `/cars/:carId` edit gated by role | – | `report_car_issue`/`log_car_care` (SECURITY DEFINER, `member_of()` check); `car_issues`/`car_care_events` have no direct INSERT policy; `cars_update_responsible` RLS policy (`is_car_responsible(id)`) |
| §13.92 swap cars on a day (drag car name onto car name) | `WeekGrid` car headers as drag sources/targets, `ConfirmDialog` listing what moves + notices | – | `preview_day_car_swap()` (read-only) / `swap_day_cars()` (SECURITY DEFINER): any member on a published, non-past day, or the Sadran on an unpublished day for planning (no notifications); refuses (`day_car_swap_blocked`) on a seat or maintenance conflict (a large-luggage request landing on a car without a large trunk is waivable: `needs_large_trunk` unless `p_allow_small_trunk`, REQ §13.111 a), or a temporary car whose owner is not the caller; `stale_version` on a stale fingerprint; a multi-day series leg on that day moves whole or splits (`'whole'`/`'day'`); `car_swapped` notifies every driver/passenger of a moved ride except the swapper, on a published day only |
| §13.78 department statistics: only the admin or the department's Sadran reads it | statistics screen (admin + Sadran) | – | `department_stats(dept, from, to)` (`SECURITY DEFINER stable`, `is_admin() or is_sadran_any(dept)` else `not_authorized`); `invalid_range` for `to < from` or a span over 400 days; also returns `servedRate`, `distinctPeople`/`distinctDrivers`, `byRideType` and a per-week `weekly` series (`DATA_MODEL.md` §7.6); a new table, `week_stats` (RLS `select` only, same `is_admin() or is_sadran_any(department_id)`), caches an *archived* week's numbers, written only by `compute_week_stats()` (`SECURITY DEFINER`, revoked from `authenticated`) from `advance_week_phases()`'s archiving step (§10) |
| §10 visibility (drafts only for Sadran/Admin, phones restricted) | – | – | RLS policies; `phone` column revoked, read via `phone_of()` |
| §11 allow-list on first login | wait page | – | trigger `handle_new_user()` on `auth.users` INSERT → `profiles.approval_status = pending|approved` via `member_invites` |
| §11 optimistic concurrency on rides | send `expected_version`, show conflict | – | `WHERE version = expected` + trigger `bump_version()`; RPCs raise `stale_version` |

---

## 8. Security model

**Authentication.** Supabase Auth with the Google provider only (email/password, magic links and anonymous sign-in disabled in `config.toml`). On first login the `handle_new_user()` trigger on `auth.users` creates a `profiles` row; if the Google email matches a `member_invites` row the profile is `approved` and its memberships are created, otherwise `approval_status = 'pending'`, admins get an `access_request` notification, and every RLS policy for pending users returns nothing except their own profile. Admins approve from the members screen (`access_approved`). Phone number is required before the app lets a member submit a request (WhatsApp links need it).

**Roles are per department.** `department_members(department_id, profile_id, role)` with role ∈ {member, sadran} (`sadran` = on the roster); global admins have `profiles.is_admin = true`. Sadran duty is an assignment: `sadran_assignments(department_id, week_start, profile_id)`, where a dated row grants an approved active member access only to that week. Permanent `department_members.role = sadran` grants all department boards and operational settings, independently of duty. `sadranim_of` resolves notification recipients through explicit duty or a deterministic weekly rotation of permanent members; `assign_week_sadran` persists that rotation at opening before notifying. Null assignment rows are retained for legacy pool editing, not as a permission source. The `STABLE SECURITY DEFINER` helper functions of `DATA_MODEL.md` §4.2 are the whole vocabulary of RLS policies: `is_approved()`, `is_admin()`, `member_of(dept)`, `sadranim_of(dept, week_start)`, `is_sadran(dept, week_start)`, `is_sadran_any(dept)`, `can_manage_week(dept, week_start)`, `is_week_public(dept, week_start)`, `shares_ride_with(profile)`, `phone_of(profile)`. They read only `auth.uid()` and their own tables and raise no data-dependent errors.

**RLS strategy.** Every table has RLS enabled and forced with no exceptions. Reads: members see rows of departments they belong to (published rides of any department are readable, per assumption §14.2; the `phone` column is revoked and only reachable through `phone_of()`); draft rides, proposals and solver runs are readable only when `can_manage_week`. Writes: direct `INSERT/UPDATE` policies are granted only for low-risk single-row edits (own notification read state, own push subscription, own profile, own car issue, own client error). Every multi-row or state-changing operation — **including creating or editing a request** (`submit_request`) — goes through a `SECURITY DEFINER` RPC that re-checks the role, so no client can, for example, set `requests.status = 'assigned'` or `is_late = false` directly. Service-role bypass is used only by Edge Functions and cron.

**Function grants.** Every `public` function starts with no `EXECUTE` grant at all (`alter default privileges … revoke execute on functions from public, anon, authenticated`, `20260910099000`) — Supabase's own default otherwise hands every new function to `anon`/`authenticated`/`service_role`. A migration that adds a browser-called RPC must `grant execute … to authenticated` explicitly; internal/cron functions and the inner `_before_planning`/`_before_series` variants of a guarded RPC get no grant at all; helpers referenced by RLS policies, views, check constraints or index expressions keep `authenticated` because they execute as the querying role. `assert_not_direct_rpc(p_function)` (`20260910099100`) backstops the allowlist for the highest-risk internal functions: it reads PostgREST's `request.path` GUC and refuses a top-level `/rpc/<name>` call from a non-admin session, while leaving nested calls from other RPCs and pg_cron unaffected. `rls_smoke.sql` TEST 14 asserts both the allowlist and the closed default. DATA_MODEL §4.2 "Function grants" has the full mechanism and migration list.

**Service-role boundaries.** Edge Functions verify their caller first: `solve` requires a user JWT (`verify_jwt = true`); `push-dispatch` and `on-ride-cancelled` are called only by pg_net with a shared `x-cron-secret` header and reject anything else; `answer-proposal` has `verify_jwt = false` because the token *is* the credential (below) — if a JWT is present it is verified too. Inside, they use the service role only to call the specific RPCs listed in §3; they never issue raw table writes. Secrets (`SUPABASE_SERVICE_ROLE_KEY`, VAPID private key, cron secret) are Edge Function secrets; the cron secret's server-side copy lives in `public.app_secrets` (`20260907092100_secure_app_settings.sql`) — RLS enabled and forced with no policies at all, so only `service_role` and `SECURITY DEFINER` functions can read it, never `anon`/`authenticated` via PostgREST (DATA_MODEL.md §6.1 item 12) — not in `app_settings` (whose `is_approved()` SELECT policy is readable by any approved member) and not the repo or `VITE_*`.

**Member's Google calendar (experimental, 2026-10-12, REQ §13.126 b).** Separate from sign-in: the browser asks Google Identity Services for a `calendar.readonly` access token in a popup (`src/features/calendar/googleIdentity.ts`) and calls the Calendar API directly (`googleSource.ts`). The token (no refresh token, about an hour) is kept in React state and, since 2026-10-22 (owner: the calendar should not reset on every reload), in `localStorage` until it expires (`storedToken.ts`: tied to the signed-in user, not restored within a minute of expiry, deleted on disconnect or when Google rejects it); the picked calendar ids are kept in `localStorage` too. No calendar data or token ever reaches Supabase. CSP (`public/_headers`) allows `accounts.google.com/gsi/…` and `www.googleapis.com` for it.

**Deep-link token (`/p/<token>`).** Answering a proposal from the link **does not require sign-in**. Rationale: the link arrives in WhatsApp, which on iOS opens it in an in-app or Safari browser context that does not share the installed PWA's session; demanding Google sign-in there costs several taps on a fresh browser and breaks the "answer in two taps" promise (REQUIREMENTS §1, UX_FLOWS §3.6). The token is therefore a *capability*:

- *Unguessable*: `send_proposal()` generates a random 128-bit secret per party (`gen_random_bytes(16)`, base64url); only `sha256(token)` is stored (`proposals.token_hash`, `proposal_parties.token_hash`). The clear token is returned to the Sadran's UI once for the WhatsApp text and the push payload.
- *Single-purpose*: it can only view and answer that one proposal for that one party; it grants no session and no other read.
- *Expiring*: unusable once the proposal itself is `expired` — its day published or passed (REQ §13.29), not a stored deadline; `proposals.expires_at` is normally null, and `answer_proposal()` re-checks `status = 'sent'`.
- *Revocable*: re-sending regenerates the token (old hash replaced → old links die); withdrawing or applying the proposal ends its validity. Withdrawal keeps the hash (O28-1, REQ §13.160): the old link still finds the proposal, cannot answer it, and `answer-proposal` returns `status: 'withdrawn'` with no trip details (plus `superseded: true` — also for `expired` — when a newer proposal on the same request was sent), so the page says why the link no longer works; `housekeeping()` scrambles ended proposals' tokens 30 days later. A failed lookup is `500 db_error` (logged), never `404 invalid_token` (O28-2).
- *Auditable*: the answer is recorded with `answered_via = 'token'` (`session` when the app had a JWT, `sadran` when recorded on behalf).

The residual risk — a forwarded message lets someone else answer — is accepted for a kibbutz-scale, low-stakes decision that the Sadran sees and can reverse. If the browser *does* have a session, the page shows the full UI (inbox link, my-week) in addition to the answer buttons; that full UI's "talk to the Sadran on WhatsApp" button is the only thing on `/p/<token>` that needs a phone number, so it calls `sadran_contact_of(department_id, week_start)` (`20260909095000_add_sadran_contact_rpc.sql`) — a session-only, `is_approved() and member_of(dept)` RPC — never the token-only response, which keeps excluding phones exactly as before.

**Browser-side headers.** `public/_headers` (copied into `dist/`, applied by Cloudflare to every response) sets a restrictive Content-Security-Policy (self + Google Fonts + `*.supabase.co`), `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` — the app's only browser-side hardening layer, since there is no custom server to set headers from (`docs/FREE_DEPLOYMENT.md` §4).

---

## 9. Notifications

One durable pipeline, three channels:

1. Business code (RPCs, triggers, the tick) calls the SQL function `enqueue_notification(recipient, event, department_id, week_start, vars, data, dedupe_key)` (DATA_MODEL §3.11). It checks `profiles.muted_events` (Sadran-role events bypass mutes while the recipient is in `sadranim_of(dept, week)`), renders title/body from `notification_templates`, writes the **in-app inbox** row (`notifications`), and — for each active push subscription of the recipient — one `push_outbox` row.
1a. **Held board changes (REQ §13.138 c/e, `20261027100000`).** While the Sadran board is open the browser marks every PostgREST call with the header `x-app-surface: board` (`src/lib/appSurface.ts`, the Supabase client's `global.fetch`; set by `useBoardSurface()`). `enqueue_notification()` then, right after the "not before publication" gate, asks `_board_hold_applies()`: header `board` + caller `can_manage_week` + an `outcome_changed` / `car_swapped` / `waitlist_resolved` notice to another person who is not a Sadran of that week, and neither `app.flushing_held_notices` nor `app.publishing` is on. If so the notice is stored in `held_notices` (`_hold_notice()`: subject = ride or request, its day, whether the recipient joins/leaves/stays, the subject's view before the first held change — from this transaction's first `audit_log` update image — and after) instead of being sent. `flush_held_notices(dept, week, days)` — called by "שלח את כל ההצעות" after `send_draft_proposals` — delivers them: per recipient and ride nothing when the ride is as they knew it, the join/leave notice as recorded, otherwise one `outcome_changed`/`board_changes` "old → new" notice (`_send_board_changes()`, lines from `text_fragments`); per request the latest notice of each kind. Calls without the header (the siddur, members, edge functions, the cron) notify at once as before. The header passes the API gateway's CORS (it reflects requested headers).
1b. **Taking a notice back (REQ §13.162 d, `20261029104100`).** `restore_closed_request()` undoes a Sadran's close by deleting the member's `request_closed` inbox row — its undelivered `push_outbox` rows go with it (`ON DELETE CASCADE`), a delivered push cannot be recalled — and a still-held `held_notices` row. The same transaction-local cleanup keeps closing to one notice: `_close_request()` deletes a "ride cancelled" notice its own release queued for the member being closed.
2. An `AFTER INSERT` trigger on `push_outbox` fires `pg_net` at `push-dispatch` for immediate delivery; `drain_push_outbox()` inside the 15-minute `app.tick()` (§10) re-drives rows still `pending` or `failed` (backoff 1/5/15/60 min, `dead` after 24 h). `push-dispatch` uses `web-push` with VAPID (pattern from the reference app's `send-weekly-notification`), deletes subscriptions on 404/410, and marks rows `sent`/`failed`.
3. The service worker (generated by `vite-plugin-pwa`, `injectManifest`) shows the notification with `dir: 'rtl'`, `lang: 'he'`, and on click focuses an open window or opens `payload.url` (a route from UX_FLOWS §2.1, e.g. `/p/<token>`, `/siddur/<dept>/<week>`, `/sadran/<dept>/<week>/board`, `/sadran/<dept>/<week>/claims/<rideId>`).

WhatsApp is not a delivery channel of this pipeline: the text and link are rendered client-side from the `whatsapp` rows of `notification_templates` and opened via `wa.me` by the Sadran. All templates (Hebrew, `{{placeholders}}`) are rows in `notification_templates`, editable by admins and seeded from UX_FLOWS §6; `he.ts` holds only UI strings (including the short event labels for the mute list).

Origin → destination display (REQ §13.93 "Display"): `notification_context()`'s `{{route}}` var reads "ל&lt;destination&gt;" or "מ&lt;origin&gt; ל&lt;destination&gt;" off the small global `text_fragments` table (fourth seeded-Hebrew location, DATA_MODEL §3.3/§3.11) depending on whether the request's origin is the department home. The handful of WhatsApp templates still rendered client-side (the proposal composer, `src/lib/whatsapp.ts`) now also use `{{route}}`/`{{origin}}` seeded copy (`20261004130300`), so those callers need the matching TS vars (`he.route.*` + a pure helper, e.g. `src/lib/routeLabel.ts` — ui-dev follow-up as of 2026-10-04) before send time, so no template anywhere renders a raw `{{route}}`.

Events — exactly the 34 of UX_FLOWS §6.1 (`notification_event` in DATA_MODEL §2; value = snake_case of the `notif.*` key): `window_open`, `window_closing`, `window_changed` (members; fired synchronously by `set_week_close_at()` when the Sadran changes a week's request-closing time, REQ §13.81), `window_closed_solve_now` (Sadran), `published`, `outcome_changed`, `proposal_received`, `proposal_answered` (Sadran), `freed_slot`, `freed_slot_auto`, `claim_approved`, `claim_declined`, `claim_contested` (Sadran), `maintenance_affects`, `late_request` (Sadran), `waitlisted_request` (Sadran), `auto_approved` (member, Sadran copy), `request_changed` (Sadran), `access_request` (Admin), `access_approved`, `status_changed`, `publish_reminder` (Sadran), `car_care` (car's responsible person, else every admin — REQ §6.6), `car_swapped` (members, REQ §13.92), `companion_added` (member named as a companion on someone else's request; AFTER INSERT trigger `on_request_companion_added()` on `request_companions`, deduped per series-or-request and person, REQ §13.135), `ride_edited` (the riders of a request someone else edited in the request form, one merged notice while unread, push per `profiles.push_on_ride_edits` — REQ §13.169, DATA_MODEL "Anyone edits rides"), `driver_reminder` (the driver of someone else's ride starting 15–30 minutes later, from the tick step `send_due_reminders()` → `send_driver_reminders()`, per `profiles.driver_reminder` — REQ §13.191), `ride_editor_added` (a member newly named an editor of someone's rides, from `set_ride_editors()`; inbox only — written by `_notify_inbox_only()`, never a `push_outbox` row — REQ §13.202), `private_car_changed` (the other owners of a private car when someone else creates, moves, cancels or joins a ride on it on a published day — AFTER triggers on `rides`/`ride_passengers`/`ride_requests` → `_notify_private_car_owners()`, one unread notice per owner, car and day, replaced quietly; variant `owner_added` from `add_car_owner()` — REQ item 227). `request_changed` also has the member variant `by_sadran` (the requester/filer of a request a Sadran edited via `submit_request`, `_notify_request_edited_by_manager()`). The two Sadran-only additions over v0.2 are fired by the cron sub-functions of §10: `advance_week_phases()` enqueues `window_closed_solve_now` when a week's request window closes, and `send_due_reminders()` enqueues `publish_reminder` once the planned publish time passes while the week is still `solving`. `car_task` (2026-10-28, REQ item 150 b: the people of a ride starting within 30 minutes get one notice listing the car's open tasks; sent by the tick step `send_car_task_notices()`, week-less, `data.url` `/my`) is the only event sent from the cron that is not week-scoped. `car_care` is week-less (`department_id` set, `week_start` null) and fired synchronously from the `report_car_issue()`/`log_car_care()` RPCs, not the cron — recipients come from `car_care_recipients(car_id)` (DATA_MODEL §4.2), never `sadranim_of()`. `waitlist_contested` and `waitlist_resolved` (contested waiting-list groups, REQ §13.75) are member events with a Sadran copy: fired synchronously from `form_waitlist_groups()`/`join_waitlist_group()` (inside `publish_siddur()` and `try_auto_approve()`) and from `resolve_waitlist_group()`/`cancel_waitlist_group()`, never from the cron; recipients are the group's members plus `sadranim_of(dept, week)`, and both deep-link to `/siddur/<dept>/<week>?day=<day>&group=<id>`. `car_swapped` (REQ §13.92, 2026-09-24) is fired synchronously from `swap_day_cars()`, only when the swapped day is published: every driver and named passenger of a moved ride (`v_board_rides.people`, profiles only) except the caller, deep-linking via `_data.ride_id` like any other ride notice, with `_vars.fromCar` passed explicitly (the pre-swap car name). `test_notification` (2026-10-11, REQ §13.125 f): one notice to the caller from `send_test_notification()`, the profile's "שליחת התראת בדיקה" — through the real pipeline, never muted. `changelog` (2026-10-19, REQ §13.139): the quiet "מה חדש" message — written by `deliver_changelog(entry_id, title, body)` straight into the caller's own `notifications` row (dedupe `changelog:<entry_id>`, `data.url` `/changelog`), **bypassing `enqueue_notification()` so no `push_outbox` row is ever created**; the browser calls it once per page load for the newest entry (`useDeliverChangelog()` in the app shell; the server dedupes) with the text of `src/i18n/he.changelog.ts` filtered to the reader's roles.

iOS: push only works when installed to the home screen; `lib/push.ts` detects `isIOS && !standalone` (as in the reference app) and the inbox shows install instructions instead of the enable button.

Realtime (optional, v1.x): the Sadran board may subscribe to `postgres_changes` on `rides` for the department/week so two Sadranim see each other's edits; the optimistic-concurrency check makes this safe even without it.

---

## 10. Scheduled jobs

**Exactly one** `pg_cron` entry exists: `SELECT app.tick()` every 15 minutes (`DATA_MODEL.md` §6 step 17). The function converts `now()` to `Asia/Jerusalem` and fires whatever is due according to each department's configured local weekday/time, so DST needs no cron rewrites. It calls, in order:

| Tick step | What is due | Action |
|---|---|---|
| `advance_week_phases()` | dept config open time (default Sun 00:00, week before target) | create `weeks` row in `open`, `window_open` to members; also promotes any `upcoming` week (materialized early for a multi-day series leg, REQ §13.77) whose `open_at` has arrived to `open`, same notification |
| | dept config close time (default Wed 12:00) | week → `solving`; later requests are `is_late`; `window_closed_solve_now` to `sadranim_of(dept, week)` |
| | after the target week ends (first tick after Sun 00:00) | week → `archived` whatever its phase (an `open`/`solving` week that was never published too, archived before the open → solving step so it sends no "solve now" — REQ §13.173 c) (read-only; fairness lookback reads it); `compute_week_stats(department_id, week_start)` runs for each just-archived week, caching its final requests/rides/hours/distinct-people figures into `week_stats` (DATA_MODEL §7.6) — waiting-list placements have settled by the time a week leaves `live`, so this is the one moment those numbers become final rather than provisional; the week's leftover `draft` proposals become `withdrawn` (O28-4, REQ §13.160; rows kept) |
| `send_due_reminders()` | `closing_reminder_hours` before close (default 24 h and 2 h) | `window_closing` to members without a request |
| `send_due_reminders()` → `send_driver_reminders()` | a published ride starting 15–30 minutes later, driven for someone else (REQ §13.191) | `driver_reminder` to its driver (variant `pickup` / `drop_off`), once per ride and start |
| | planned publish time (`publish_dow`/`publish_time`) passes while `weeks.phase = 'solving'` | `publish_reminder` to the Sadranim, once (`weeks.publish_reminder_sent_at`) |
| | proposal unanswered | WhatsApp reminder text offered to the Sadran (`wa.reminder`), no automatic push |
| `expire_proposals()` | `sent` whose day (Asia/Jerusalem) is published (`is_day_public()`) or has passed — no timer (REQ §13.29) | → `expired`, request falls back to `previous_status`, Sadran notified (`proposal_answered` with answer "expired"); also called from the end of `publish_siddur()` so a publish settles that day's proposals immediately |
| `flush_sadran_digests()` | `sadran_digest_items` queued by `enqueue_notification()` (plain `request_changed` / `waitlisted_request` to a Sadran of the week) | one `request_changed` variant `digest` per Sadran and week: unsettled changes, plus waiting requests when `profiles.sadran_waitlist_notices` — REQ item 255 (SN1) |
| `notify_unpublished_after_close()` | a published/live week whose request window was opened again after a publish (`published_at < close_at`) and closed within the last day | `window_closed_solve_now` variant `unpublished_days` to the week's Sadranim naming the days still unpublished; once per closing time (also sent at once by a manual close) — REQ item 281 |
| `refresh_week_travel()` | a non-archived week whose `close_at` passed within the last two days and is later than `weeks.travel_refreshed_at` (REQ item 290) | typed places linked (`_link_typed_places`); pg_net → `destination-route` `{mode:'refresh_week'}` (x-cron-secret), which locates the week's places with no coordinates and stores Google drives for its consecutive place pairs with none (`week_travel_todo` / `store_week_travel`); once per close |
| `remind_unsent_board_changes()` | a Sadran's unsent board draft or held change (`held_notices`) older than `department_settings.send_all_reminder_minutes` (default 30), any day of a non-archived week | `publish_reminder` variant `unsent_changes` to that Sadran, deep link to the board; once per batch (`unsent_change_reminders.last_reminded_at`) — REQ §13.138 h |
| `drain_push_outbox()` | `push_outbox` rows `pending`/`failed` with `next_attempt_at <= now()` | pg_net → `push-dispatch`; `dead` after 24 h |
| `housekeeping()` | every tick: freed-slot offers past `expires_at`; once per local day (watermark `housekeeping_last_run`, a JSON string — read as such since `20261029103100`; before, the daily block ran every tick): `materialize_templates()`; 03:00 local: prunes | close stale offers; `materialize_templates()` is a no-op (2026-09-10: repeating requests are member-dismissable suggestions via `v_request_template_suggestions`, never auto-submitted — DATA_MODEL §3.6; kept only so this call site needs no change); prune `notifications`, `push_outbox`, `client_errors`, `audit_log`, dead subscriptions, old `token_hash`es (DATA_MODEL §8) |

Outside Postgres: there is **no keep-alive workflow** (`.github/workflows/` has only `ci.yml`, which runs on push/PR/schedule for testing, not as a ping). The Supabase Free project pauses after 7 days with no API activity and is un-paused by hand in the dashboard — an accepted limitation for a small kibbutz-scale rollout (`docs/FREE_DEPLOYMENT.md` §9, "Free-plan limits").

Each step is idempotent (`weeks.opened_notified_at` etc., dedupe keys on notifications) so a missed or doubled run is harmless. **Locks:** the whole tick is one transaction (each step a subtransaction), so a row lock a step takes is held until the last step finishes; steps lock only rows they will change (`expire_proposals()` locks just the requests with a proposal due to expire, `skip locked`, since `20261029105100`). `app.tick(p_now)` accepts an explicit instant for tests (DST weeks).

Since `20260910099100`, `app.tick()` runs each of its steps (`advance_week_phases`, `send_due_reminders`, `expire_proposals`, `remind_unsent_board_changes` — added `20261027100100`, REQ §13.138 h — `flush_sadran_digests` — added `20261119210100`, REQ item 255 — `drain_push_outbox`, `housekeeping`) in its own exception block: a failing step is logged with `raise warning` and recorded in `app_settings.tick_last_error` (`{step, message, sqlstate, at}`), and the remaining steps still run (previously one raising step silently stalled reminders, proposal expiry and push delivery until someone noticed).

Not part of the tick: `sadran_contact_of(department_id, week_start)` (§8) is a synchronous, on-demand RPC — a signed-in member's own request, never cron or an edge function — and the only path by which a phone number reaches the `/p/<token>` page at all.

---

## 11. Time-zone handling

- All timestamps are `timestamptz` (UTC on the wire). Configured wall-clock values (window open/close, publish reminder) are stored as `(weekday, time)` in local Israel time, never as UTC offsets.
- Target week is identified by `week_start date` (the Sunday) — a date has no time zone, so keys never shift across DST.
- Browser: `date-fns-tz` `fromZonedTime`/`toZonedTime` with the constant `TZ = 'Asia/Jerusalem'` in `lib/time.ts`; the user's device time zone is ignored (a member abroad still sees kibbutz time). Postgres: `AT TIME ZONE 'Asia/Jerusalem'`.
- 15-minute grid enforced on local wall-clock minutes (`CHECK (extract(minute from starts_at at time zone 'Asia/Jerusalem')::int % 15 = 0)`).
- Durations are computed from absolute instants, so a ride spanning the spring-forward night is 1 hour shorter on the clock but correct in the constraint and on the board (the board draws by absolute offset from week start).
- Vitest fixtures include the two 2027 DST transition weeks.

---

## 12. Error handling and optimistic concurrency

- **Rides, requests and proposals carry `version int`.** Every mutating RPC takes `p_expected_version`; the `bump_version()` trigger increments on update. A mismatch → the RPC raises `stale_version` with custom `SQLSTATE 'P0409'`; the client shows "someone changed this ride" with the fresh row and a retry. Board drag/resize applies optimistically through TanStack Query `onMutate` and rolls back on conflict.
- **Hard invariants are constraints**, not code paths: car exclusion constraint, request status guard, `car_fits()` in the seat-fit constraint trigger and in `try_auto_approve()`. Constraint violations map to Hebrew messages through `lib/errors.ts` keyed by `SQLSTATE`/constraint name.
- **Solver never corrupts the draft**: it is pure and runs to completion in memory; only then does `apply_solver_result` write, in one transaction, with a compare of the week's state fingerprint read before the solver input (`solver_state_fingerprint`, the payload's `state_fingerprint`; under a per-week advisory lock, so two Sadrans' simultaneous auto-fills run one after the other) so a stale result (someone edited the board mid-run) is rejected as `stale_input` instead of applied. Exceptions inside the solver are caught in the browser and reported; the DB is untouched.
- **Edge Functions** return `{error: {code}}` (a stable machine code, never Hebrew — CLAUDE.md hard rule 3) with proper HTTP codes; callers with a UI reader (`answer-proposal`, `destination-route`) map the code to Hebrew client-side (`src/features/proposals/api.ts`, `src/features/admin/destinations/api.ts`), reusing `he.memberErrors`/`he.adminDestinations` where the code already has an entry. `push-dispatch`/`on-ride-cancelled` have no UI reader (called only by pg_net/cron or an admin flush) so their codes/log lines stay plain English. The client never shows raw errors. Push failures never fail the business transaction (outbox pattern).
- **Undo on the board** is client-side history of applied mutations replayed with version checks; it never bypasses RPC.
- Errors are logged to Supabase logs; a small `client_errors` table receives uncaught front-end errors (rate-limited, RLS insert-only). Written since E1 (2026-10-07) by `reportClientError()` (`src/features/diagnostics/`) from the global `error`/`unhandledrejection` handlers, `ErrorScreen` and `toAppError` (unexpected `unknown`/`network` codes only, never expected business refusals); deduped per message for 60 s and capped at 20 reports per page session client-side, plus the 20/hour/profile DB trigger; URLs are sanitised (`/p/<token>` masked). Admins read the latest 200 at `/admin/errors` (UX_FLOWS §5.13). A lazy chunk that fails to load after a deploy (the Worker answers the old chunk's URL with `index.html`: "'text/html' is not a valid JavaScript MIME type") reloads the page once instead of showing the error screen — `vite:preloadError` in `src/main.tsx`, at most once a minute per tab (2026-10-13). An installed app left open in the background on an old build checks for a newer service worker when it returns to the foreground (at most every 5 minutes); once a new build has taken over, the page reloads the next time it is hidden, except on a form page (`/new`, `/edit`) (2026-10-15). The service worker serves page navigations network-first (precached `index.html` only offline), so a page from before a deploy is no longer served cache-first; and `public/boot-recover.js` (first script in `index.html`, plain JS, allowed by `script-src 'self'`) catches a failed load of the app's own `/assets/` scripts — the blank-page case, before `main.tsx` can run — and reloads once, then once more after emptying the caches (the service worker stays registered — unregistering it would cancel the device's push subscription; localStorage is never touched), then gives up (no loop) (Safari, 2026-10-16).

### 12.1 Browser data caching and polling (2026-10-23, perf/redundant-calls)

One policy in `src/lib/queryPolicy.ts` (installed by `createQueryClient()` in `main.tsx`), chosen per query-key family, so a hook does not set its own `staleTime` for these:

Every family refetches when the window regains focus (a resumed PWA catches up); `staleTime` gates it. Keys are classified by exact position (`queryTier()`), and `queryPolicy.test.ts` enumerates every builder of the involved key factories, so an unclassified new key fails the test.

| Family | Keys | Fresh for |
|---|---|---|
| Permissions / context | `auth` (departments, isSadran, isSadranAnywhere, departmentMembers), `context`, `operations`, `siddur`/`departments`, `sadran` `mine`, `[sadran, dept, members]`, `[sadran, dept, switchableWeeks]` | 1 min |
| Week rows (phase) | `siddur`/`weeks`, `[sadran, dept, week, weekRow]` | 2 min |
| Catalogs | `auth` profile, `fleet` (cars, destinations, rideTypes, seatConfigs, turnaroundMinutes), `sadran` cars/seatConfigs/destinations/rideTypes/settings/activePolicy (+ options)/whatsappTemplates | 10 min |
| Everything else (rides, board, requests, inbox, proposals) | | 30 s |

Edits still show at once for the person who made them: `invalidateQueries` ignores `staleTime`, and any successful mutation made on an `/admin/**` page invalidates all non-30 s families (`MutationCache.onSuccess`). Other writers (the Sadran on the board, members' profile) already invalidate their own keys.

**Catalogs survive a page reload (2026-11-12, PF1; `src/lib/catalogPersist.ts`).** The catalog-tier queries — and only those: never rides, requests, members or permissions — are saved on the device (`localStorage`, key `carshare.catalogCache.v1`, per member and app version) and put back before the first screen mounts (`setCatalogOwner()` from `SessionProvider`). A copy younger than the 10-minute catalog freshness is used as is (the same freshness the in-memory policy already allows); an older one (up to 7 days) is shown at once and re-read 8 s later, after the screen's own calls; another member's or another version's copy is discarded, and sign-out clears it. Measured on the debug copy: a board reload 42 → 32 API calls, a siddur reload 37 → 30.

**The member screens' data survives a reopen too (2026-11-17, REQ item 247; `src/lib/sessionPersist.ts`).** The families `siddur`, `requests`, `rides`, `inbox`, `auth`, `context`, `member`, `waitlist`, `carTasks` (not their catalog-tier keys, never `sadran`) are saved in `localStorage` (`carshare.sessionCache.v1`, per member and app version, entries ≤ 400 kB, ≤ 2.5 MB in all, newest first, only JSON-safe data, written 3 s after a success) and put back by `setSessionOwner()` from `SessionProvider` before the screens mount, with `dataUpdatedAt` 1 — out of date, so every screen re-reads its own on mount. `SyncToast` (`useSyncExternalStore` on the module) shows "מסנכרן…" in orange while a restored query with an observer is fetching (capped at 45 s); sign-out wipes the copy.

**One call for a week's data (2026-11-12, PF1 DC2b/DC2c; `week_parts()`, `src/lib/weekPartsBatcher.ts`).** The week-scoped reads of the board and the siddur — the week row, rides, the board's requests, proposals, freed-car offers, held notices, car locations, open waiting-list groups and their held cars, the siddur's waiting list, pending ride changes — keep their own query keys, hooks and cache policy, but their fetchers all go through `fetchWeekPart(dept, week, part)` (`features/rides/api.ts`). Reads of one department-week that start within 10 ms of each other — a screen opening, the refresh after a change on the acting device, the live-sync refresh on a watching device — travel as **one** `week_parts(dept, week, parts[])` call that returns only the asked-for parts; each query gets its own part or its own error. A read never joins a call already on its way (that call may have read before the change that caused the read). Not in it: `request_notes` (cached per request version), `merge_previews` (its arguments come from the board), the catalogs and the inputs a week change does not move. `invalidateWeekData()` and the live-sync invalidation are unchanged — they still invalidate keys; the fetchers do the grouping.

**At most 6 database calls per tab at once (2026-11-28, SW1; `src/lib/callLimit.ts`).** A page load fires 31–43 database API calls; over HTTP/2 the browser sent up to 20 together, and each one in flight holds a database connection (~15 MB once warm) on the free-tier box, so a few people opening pages together made it swap. The client's `fetch` wrapper lets at most 6 `/rest/v1/` calls of a tab be open; the rest wait in arrival order, saves included (owner 2026-11-28: plain order). A finishing call hands its slot to the next waiting one; a waiting call whose signal aborts is dropped unsent. Sign-in (`/auth/v1/`) and edge functions never wait. The wait is outside the slow-call timing below.

**Slow calls are recorded (2026-11-12, PF1; `src/lib/slowCalls.ts`).** The client's `fetch` wrapper times every database call; calls over 3 s are summarized into one `client_errors` row (context `perf:slow`: names, durations, calls in flight — no query strings or bodies) once the page has had no call in flight for 10 s. At most one report per 5 minutes and 6 per page, never retried, and the report's own insert is not timed — a slow moment never gets an extra call from it.

Polling: only three timers remain — the unread-notification count (60 s), the Inbox's unscoped ride-change answer block (`useRideChanges` without `scoped`, 60 s; RLS limits it to what the person may see in all their departments, current week onward) and the "waiting for approval" page's profile check. Week screens do not poll their lists; they watch change counters (below). Idle screens otherwise make no requests.

#### Change counters and live updates (REQ item 149)

Week screens learn about other people's changes from a counter, not from timers on every list (DATA_MODEL §3.13):

- **Counters.** `week_change_seq(department, week)` holds `seq` (any change — Sadran screens) and `public_seq` (changes members can see: published/live days, sent proposals, publish, held-notice flush, week phase/days/close time); `department_change_seq` counts catalog changes (cars, maintenance blocks, settings, members, policies). Statement-level triggers note the affected keys; one deferred trigger bumps each counter once at commit, so a 90-row solve or publish is one bump and writers never queue on the counter row during their transactions.
- **Version check** (`features/liveSync/watcher.ts`, `useWeekChangeWatch(dept, weeks, scope)`): `week_change_seqs(dept, weeks[])` — one small RPC — on mount, on `visibilitychange` → visible, on `online`, and every **60 s** while every live channel of the screen is joined, every **15 s** otherwise (no channel, refused, failed, disconnected). Correctness rests on this alone; the live channels below only shorten the delay. Last-seen values are kept per page session, so a re-mounted screen compares with what the previous mount saw.
- **Lean refresh** (`features/liveSync/invalidation.ts`) when a counter moved: that week's `siddur` rides / car locations / car start locations, the department's week rows, my upcoming rides and children's rides, ride changes, car neighbours, the open ride sheet, my requests / freed offers (not an open request form), the week's waiting list; Sadran scope adds `["sadran", dept, week, …]` (board, requests, proposals, held notices, readiness, …) and merge previews / series legs / proposal parties. The department counter refreshes the department's catalog keys. Not `invalidateWeekData`'s broad set, which stays for the person who made a change. Member screens wait a random 0–3 s first.
- **Live channels (Realtime broadcast, D2 — latency only).** The same commit-time flush sends one private broadcast per bumped week counter (`realtime.send`, event `changed`, payload `{seq, tab}` — no row data; `tab` = the changing page's `x-tab-id` header, null for cron/edge/SQL): topic `week:<dept>:<week>:sadran` on every change, `week:<dept>:<week>:public` only when `public_seq` moved. Joining is authorised by RLS on `realtime.messages` (`week_topics_select` → `realtime_topic_authorized(topic)`: public = `member_of` ∨ admin, sadran = `can_manage_week`); there is no INSERT policy, so browsers cannot broadcast. The browser (`features/liveSync/realtime.ts`) opens one private channel per watched week (shared by screens of the same tab; supabase-js multiplexes all of a tab's channels over one socket), `setAuth` with the session token first. A channel no screen watches any more stays joined for 60 s (`LEAVE_LINGER_MS`) before it is removed, so moving between screens (siddur ⇄ my rides) reuses it — every join costs a `realtime.authorize` call in the database (PF1: ~121 ms each in production, 2026-11-08), and before the linger every navigation left and re-joined every channel. A broadcast is debounced 500 ms (plus the member jitter) and invalidates the same lean set, and moves the last-seen counter so the next check does not refresh twice. **Own changes (O28-8, 2026-10-28):** every database API call carries the page's random `x-tab-id` (`src/lib/tabId.ts`); `invalidateWeekData()` notes the week as refreshed (`src/lib/ownRefresh.ts`), and a broadcast carrying this page's own tab waits 3 s (it often arrives before the call's response) and reloads nothing if the page refetched that week itself in the meantime — one reload per action instead of two; anyone else's broadcast is unaffected. An action that knows the rides it changed (ride edit, passengers, driver, notes, cancel, unassign, unmerge, hand-over) passes their ids: those rides are read on their own (`week_board_rides_subset`, a few ms) and patched into the week's ride lists on screen at once, while the full reload — which brings any side effects on other rides — runs behind them (a patch older than a full read that landed meanwhile is dropped; a list nobody watches is not patched, it stays invalidated). `fairness_stats` / `car_start_locations` (earlier weeks only), `car_mileage_totals` (moves only with confirmed rides; 10-minute staleTime) and `place_travel_for_week` (keyed by the week's place set, `weekPlacesKey`) are not reloaded by a week's own changes — neither by `invalidateWeekData` nor by the live-sync refresh (`NOT_MOVED_BY_WEEK_CHANGES`, `lib/queryPolicy.ts`). With known changed rides, only the `merge_preview` queries those rides can touch reload (the rides, their cars before and after, the requests on them; an unknown host ride reloads). The board's private notes (`request_notes`) are cached per `(request, version)` and read only for requests that changed. **Single flight (REQ §13.163):** the watcher never starts a refresh while its previous one is still loading — the changes meanwhile run as one more refresh after it (a browser-side cancel does not stop the database query). A query that hit `statement_timeout` (SQLSTATE 57014 → `server_busy`) is reported but never retried. 30 s after the tab is hidden its channels are left (removed after the 60 s linger; the socket closes with the last one), so a forgotten tab does not hold a connection; on visible the check runs at once and the channels re-join. CHANNEL_ERROR / TIMED_OUT / CLOSED → the screen polls every 15 s and re-joins with backoff (5 s doubling to 5 min, at once on `online`); at most one report per page session goes to `client_errors` (visible on `/admin/errors`): a server refusal of the join at once as `realtime_channel_refused: <status>`, a network drop (socket error/close, heartbeat, timeout — `isTransportDrop()`) only when the channel is still down after 4 attempts in a row while visible and online, as `realtime_channel_down: <status> (n attempts)` — that is how hitting the plan's connection limit shows. Drops that heal on a retry (a phone sleeping, the PWA in the background, a network switch) are not reported (2026-11-09: they were ~25 reports a day in production, none a refusal). Screens may open channels only for a department the viewer belongs to (`realtime` option); a read-only visitor of another department's siddur uses the 15 s check. Test hook: `<html data-live-sync="live|polling" data-live-sync-broadcasts="n">`.
- **Budget on Supabase Free** (200 concurrent connections, 100 messages/s averaged over a minute, 2 M messages/month; each delivered copy counts). Connections: one per visible tab (+30 s after hiding) — ~40 members realistically keep 5–20 open at peak. Messages: each writing transaction sends 1 Sadran-topic message (delivered to the 1–2 open Sadran screens) and, if members can see it, 1 public-topic message (delivered to every member screen open on that week). A publish ≈ 1 × open member screens (≤ 40) + 2 ≈ 45 deliveries in one second → < 1/s over the minute. A working day (~150 writes, ~60 member-visible, ~5 member screens open on average) ≈ 150 × 2 + 60 × 5 + publish bursts ≈ 650–700 deliveries ≈ 20 k/month, about 1 % of the quota. Version checks are ordinary PostgREST calls: 1/min per visible screen with a live channel, 4/min without.
- **Production settings (Supabase dashboard; the hosted project is configured by hand, `supabase config push` is never run).** Realtime is on by default on Free and Broadcast-from-database needs no publication. After `db push`: Realtime → Policies shows `week_topics_select` on `realtime.messages`. Recommended: Project Settings → Realtime → turn **off** "Allow public access" (the app uses private channels only). Leave the connection/message limits at the plan defaults. `supabase/config.toml` already has `[realtime] enabled = true` for the local stack; nothing changed there.
- **Return to the tab (counter gating, `src/lib/counterGate.ts`).** `refetchOnWindowFocus` is a function (`queryPolicy.ts`): a counter-covered week query skips the "older than 30 s" focus refetch while a mounted `useWeekChangeWatch` covers its week and has read the counter at least once, because the watcher's own check on `visibilitychange` invalidates exactly what moved; older than **5 minutes** it refetches regardless. Gated: `["siddur","boardRides",dept,week]`, scoped `["siddur","rideChanges",user,dept,week]` (no `fromWeek`), `["waitlist",dept,week]`, and under a Sadran-scope watch `["sadran",dept,week,…]` for `boardRides`, `requestsWithNames`, `proposals`, `heldNotices`, `publicationReadiness`, `freedOffers`. Not gated (today's behaviour): `myUpcomingRides` (the server drops ended rides with the client clock, `p_now`, so only a refetch removes them; a manager also sees draft rides that never move `public_seq`), Inbox/unscoped ride changes, cross-week request lists, catalogs, solver figures (`fairnessStats`, `mileageTotals`, `carStartLocations`, `placeTravel`), car locations/neighbours, `weekRow`, other-department siddur (no watcher) and permissions. A manager on a public-scope screen (`/my`) or with the role still loading registers with `gate: false`. Clock-derived marks (now/past, car-now, tight "!") are computed in render from the browser clock (`week_board_rides` and `v_board_rides` contain no `now()`); because the focus refetch that used to re-render the host screen is gone, `useWeekChangeWatch` re-renders its screen on every return. Coverage is enforced: `supabase/tests/week_change_seq.sql` section 12 fails when a table read by `v_board_rides` (pg_depend, nested views included) or named in `week_board_rides`/`my_upcoming_rides` has no `wcs_*` trigger (display-name catalogs `children`, `destinations`, `profiles`, `ride_types` are exempt, so a rename shows within the 5-minute cap).
- **Mounted on** the siddur (shown week; `sadran` scope when the viewer manages the week, else `public`), "my rides" `/my` (the department's non-archived weeks, `public`), the board and the publish screen (`sadran`). The polls they replaced are gone: `useMyUpcomingRides` 30 s, scoped `useRideChanges` 60 s, `usePublicationReadiness` 15 s (readiness is under `["sadran", dept, week]`, refreshed on every Sadran-counter move).
- **Request submission (2026-10-24, `RequestForm.performSubmit`).** One `submit_request`, then only the follow-up calls that have something to do: `set_request_companions` / `set_request_children` in parallel and only when somebody is named (edit: when the set changed; children are also needed when an edited request had named children, because the payload's seat counts leave them out), then `save_request_template` / `stop_request_template` (they read the people just stored). A multi-day series sets people on all legs in parallel. The mutations take `deferInvalidation`; the form refreshes once at the end through `invalidateSubmittedRequest` (`features/requests/submitInvalidation.ts`: my requests, my upcoming rides, the request, its week's board data, plus people/template keys when those changed). When the form is left by navigation (no `onDone`) the keys are only marked stale (`refetchType: 'none'`): the still-mounted form must not reload its catalogs, template suggestions and route previews, and the next screen's mount refetches what it shows; an overlay that stays on its page (`onDone`) refetches active queries. Server side `set_request_children` / `save_request_template` write to `requests` only when something changed (a `requests` write fires ~20 triggers: audit, version, change counters). Production build, phone profile (80 ms RTT), median of 10: simple round trip click→confirmation 455 → 175 ms, 32 → 14 requests until idle; series 1060 → 181 ms (docs/TODO.md "Submit path").

`ensure_department_weeks` (catch-up of week rows) runs at most once per department per session (30 min TTL for a long-lived PWA, cleared on sign-out — `features/siddur/ensureWeeksCache.ts`), not before every week read. The profile row and `phone_of` are fetched in parallel inside the cached profile query. The admin members list takes phones from the single `profile_phones` call in `fetchAllProfiles`. The active policy is derived from the policy-options query (one request), turnaround minutes from the department-settings query, and `useDepartments` shares `useActiveDepartment`'s department list.

Week ride reads (siddur, board, `/my` week view, member export, publish diff) call `week_board_rides(dept, week)` instead of filtering `v_board_rides`: same rows and content, same RLS (security invoker), but each table's policy runs once per row instead of at every nested reference of the view (DATA_MODEL `week_board_rides`). Single-ride reads (`?ride=`) and "my rides" (`my_upcoming_rides`, which reads the view by an id array) stay on the view.

---

## 13. Environment variables

| Where | Name | Purpose |
|---|---|---|
| Cloudflare Worker build vars / `.env.local` | `VITE_SUPABASE_URL` | Project URL |
| | `VITE_SUPABASE_ANON_KEY` | Publishable key (RLS applies) |
| | `VITE_VAPID_PUBLIC_KEY` | Push subscription (public, not a secret) |
| | `VITE_APP_URL` | Absolute base for deep links in WhatsApp text |
| Edge Function secrets | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Injected by Supabase |
| | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | web-push |
| | `CRON_SECRET` | Shared header for pg_net → `push-dispatch`, `on-ride-cancelled` |
| `public.app_secrets` table (RLS enabled + forced, no policies — `service_role`/`SECURITY DEFINER` only, DATA_MODEL.md §6.1 item 12) | `cron_secret` | Used by `dispatch_push_outbox_row()`/`cancel_ride()` for pg_net calls (deep-link tokens need no secret: random, stored hashed) |
| `public.app_settings` table (`is_approved()` SELECT — non-secret only) | `push_dispatch_url`, `on_ride_cancelled_url`, `destination_route_url` (optional — derived from `on_ride_cancelled_url`), `housekeeping_last_run` | URLs/watermarks pg_net and cron read; never credentials |
| Supabase Auth | Google client ID/secret | Set in dashboard / `config.toml [auth.external.google]` for local (never pushed to the hosted project — `supabase config push` is never run, `docs/FREE_DEPLOYMENT.md` §5/§2) |
| Operator's own machine (not CI) | Supabase CLI session (`supabase login`), linked project ref | `supabase db push`, `supabase functions deploy <fn>` — both run by hand, never from CI (§14) |

`.env.example` is committed; `.env*` are gitignored.

---

## 14. Local development, testing, deployment

**Local**: `npm run db:start` (`supabase start` — Docker: Postgres, Auth, PostgREST, Edge runtime, Inbucket), `npm run db:reset` (`supabase db reset`) applies `supabase/migrations` then `supabase/seed.sql`, `npm run db:types` writes `src/integrations/supabase/types.ts`, `npm run dev` serves on `:8080`. Google OAuth locally uses a test client with `http://localhost:54321/auth/v1/callback`. Edge Functions run with `npm run functions:serve` (`supabase functions serve --env-file supabase/.env.local`). npm is the only package manager (no pnpm/bun); the command table is in `CLAUDE.md`.

**Tests**: Vitest for `src/solver` (golden-file determinism tests, seat fitting, merge detection, freed-slot matching), `src/solver/rules/*` (policy scoring), and `src/lib` (time, week math, wa.me URL building). Playwright (`e2e/`, 27 specs) runs against the local stack with seeded users bypassing Google via `supabase.auth.admin.generateLink` in a fixture. CI (`.github/workflows/ci.yml`) has three jobs: `check` (lint, typecheck, unit tests, solver-bundle-freshness check, production build) on every push; `database` (`supabase start` on a throwaway local stack, migrations + seed replay, generated-types-freshness check, `npm run db:test`) on every push; `e2e` nightly (03:00 Asia/Jerusalem) and on `workflow_dispatch` — not on every push or PR, since the suite is serial (`workers = 1`) and takes several minutes.

**Deployment**: the frontend and the backend deploy on separate, independent paths — there is no single pipeline that does both.

```mermaid
flowchart LR
  dev[git push to main] --> gh[GitHub Actions: CI]
  gh --> checkjob[check + database jobs]
  dev --> cf[Cloudflare builds the Worker<br/>npm run build + wrangler deploy]
  op[Operator, by hand] --> dbpush[supabase db push]
  op --> fndeploy[supabase functions deploy fn]
```

Cloudflare's Git integration rebuilds and redeploys the `carsiddur` Worker automatically on every push to the deploy branch (`npm run build`, `npx wrangler deploy`); this is unrelated to CI passing or failing. Database migrations and Edge Function deploys are **manual, separate steps** run from an operator's machine (`npx supabase db push`, `npx supabase functions deploy <fn>` — `docs/FREE_DEPLOYMENT.md` §§1–3, 8) — CI does not apply migrations or deploy functions. The ordering rule is "additive migration first, UI second, destructive migration only after the UI no longer needs the column" — so `db push` runs before the Cloudflare build that depends on it goes live, but nothing enforces that order automatically; the operator sequences it by hand per the checklist. Rollback of the SPA is a Cloudflare rollback to a previous deployment; DB migrations are forward-only (write a compensating migration).

---

## 15. Cost and upgrade path

| Item | Tier | Monthly cost | Limits that matter here |
|---|---|---|---|
| Supabase | Free | $0 | 500 MB database, 1 GB storage, 50k monthly active users, 500k Edge Function invocations, 2 projects; **project pauses after 7 days with no API activity** and must be un-paused manually in the dashboard — there is no keep-alive workaround (`docs/FREE_DEPLOYMENT.md` §9) |
| Cloudflare Workers/Pages | Free | $0 | Static assets served by the `carsiddur` Worker; Pages builds capped at 500/month — check current request/build limits before launch (`docs/FREE_DEPLOYMENT.md` "Free-plan limits") |
| Google OAuth | – | $0 | Requires a Google Cloud project and verified consent screen (one-time setup) |
| Web push (VAPID) | – | $0 | No third party; keys generated once |
| GitHub | Free | $0 | 2,000 Actions minutes/month (ample) |
| Domain (optional) | – | ~$1/mo equivalent | Custom domain on the Cloudflare Worker |

Sizing: 300 requests/week ≈ 16k requests/year; with rides, proposals, notifications and audit rows the database grows roughly 30–60 MB per year, so 500 MB lasts many years. 50k MAU is two orders of magnitude above a kibbutz.

Upgrade triggers and path:

| Trigger | Action | Cost |
|---|---|---|
| The project pauses during a quiet period (e.g. holidays) more than once, or manual un-pausing is not acceptable | Supabase Pro: no pausing, 8 GB DB, 7-day point-in-time backups, email support | $25/mo |
| Need for backups you can restore yourself before Pro | `npm run db:export` weekly by hand to off-site storage (free, `docs/FREE_DEPLOYMENT.md` §8) | $0 |
| The Worker exceeds free-tier request/build limits, or a second developer needs deploy access | Cloudflare Workers Paid plan (check current pricing before upgrading) | see Cloudflare's current pricing |
| Email channel (v1.x) | Resend free tier (3k emails/month) via an Edge Function | $0 until exceeded |

Nothing in the architecture changes on upgrade; only the plan does.

---

## 16. Decisions (ADR summary)

| # | Decision | Why | Alternatives considered |
|---|---|---|---|
| 1 | Vite + React 18 + TypeScript strict | Same stack as the reference app the team knows; SPA is enough (no SEO); strict types catch scheduling bugs early | Next.js (SSR unneeded, Vercel lock-in deeper); SvelteKit (team unfamiliar) |
| 2 | shadcn/ui on Radix + Tailwind | Accessible primitives, RTL-friendly via `dir` attribute, code lives in repo so it can be tuned for Hebrew | MUI (heavy, harder RTL theming); headless-only (more work) |
| 3 | TanStack Query for server state | Cache, invalidation and optimistic updates for the board with little code | Redux Toolkit Query (more boilerplate); raw `useEffect` (bug-prone) |
| 4 | react-hook-form + zod | One schema drives validation and TS types for the request form | Formik (less TS-friendly); custom |
| 5 | date-fns + date-fns-tz, fixed `Asia/Jerusalem` | Small, tree-shakeable, explicit zone conversion | Luxon/Day.js (fine, but reference app already used date-fns); Temporal (not yet shippable) |
| 6 | Hebrew strings in `src/i18n/he.ts` | REQUIREMENTS §11 requires centralization for a second language later | i18next (runtime cost, overkill for one language now) |
| 7 | PWA via `vite-plugin-pwa` (`injectManifest`) | Installable, offline shell, our own push handlers in the SW | Hand-written `sw.js` (reference app; no precache/versioning) |
| 8 | Web push with VAPID from an Edge Function using `web-push` | Free, no vendor, proven in the reference app | Firebase Cloud Messaging (extra vendor); OneSignal (free tier limits, data leaves) |
| 9 | Supabase (Postgres + Auth + RLS + Edge Functions) | Whole backend is "database with rules"; free tier fits; local stack in Docker | Firebase (weak relational model for scheduling); custom Node + Postgres (server to run and pay for); PocketBase (single-node, no managed free tier) |
| 10 | Google sign-in only, with allow-list | Every member has Gmail; no passwords to support; REQUIREMENTS §11 | Magic links (email deliverability), phone OTP (costs money) |
| 11 | RLS on every table + `SECURITY DEFINER` RPCs for state changes | Server-side enforcement per §10; RPCs keep multi-row invariants atomic | Trust the client (rejected); put all logic in Edge Functions (slower, more code, RLS still needed) |
| 12 | `pg_cron` + `pg_net` with a 15-minute local-time tick | No external scheduler; DST-safe by computing local time inside the tick | Vercel Cron (Hobby limits to daily); GitHub Actions cron (imprecise); per-event cron rows (DST rewrites) |
| 13 | Solver as pure TS in `src/solver`, runs in browser and Edge | Instant preview for Sadran, testable with Vitest, same code server-side | Python service (hosting cost); SQL-only solver (unreadable, hard to explain); OR-Tools/WASM (heavy for 300×15) |
| 14 | Priority policy as data (JSON) with rule-type code in `rules/*` | Admins change weights without deploys (§7.2); new rule type is a small skill-guided task | Hard-coded weights (rejected by §7.2); user-written expressions (unsafe, untestable) |
| 15 | Hand-written migrations, generated types | Readable history, reviewable RLS; `types.ts` keeps client queries type-safe | Lovable-generated migrations (reference app: opaque UUID filenames); Prisma/Drizzle (second schema source of truth) |
| 16 | Random, hashed, single-purpose deep-link token; **no sign-in to answer** | WhatsApp on iOS opens links in a browser that does not share the installed PWA's session; answering must work in two taps; the token expires with the proposal and is revoked on re-send; forwarding risk accepted at kibbutz scale (§8) | HMAC token bound to the signed-in user (safe if forwarded, but forces Google sign-in in a fresh browser — rejected 2026-09-06); plain `/proposals/<id>` (leaks id, no expiry) |
| 17 | Optimistic concurrency via `version` + exclusion constraint | Two Sadranim or a member and a Sadran can edit safely without locks; §11 reliability | Pessimistic row locks (bad over HTTP); last-write-wins (data loss) |
| 18 | Outbox table for push | Business transaction never fails because a push service is down; retries are cheap | Fire-and-forget from triggers (lost pushes); queue service (cost) |
| 19 | Cloudflare Worker (`carsiddur`, static assets) + Supabase Free, documented upgrade — **superseded 2026-09-11**: originally Vercel Hobby, moved to Cloudflare (both free, equivalent capability; §14/§15) | §11 cost requirement; upgrades are plan changes, not rewrites | Vercel Hobby (the original choice, dropped for no stated functional reason); self-hosting Supabase (ops burden) |
| 20 | Single repo, feature folders, no monorepo | One deployable app plus one Supabase project; tooling stays simple | Turborepo with `packages/solver` (worth it only if a second app appears) |
| 21 | Vitest + Playwright against local Supabase | Unit-test the pure core; e2e the four flows in §11 on a real database | Mock Supabase in e2e (misses RLS bugs); Cypress (slower, no parallel free tier) |
| 22 | WhatsApp via `wa.me` links only | Free, one tap for the Sadran; API is out of scope (§12) | WhatsApp Business API (cost, approval); Twilio (cost) |
## TODO enforcement additions — 2026-09-07

Owned ride editing and collision consent are enforced in Postgres RPCs, with the UI ownership predicate only controlling gestures. Pending published-ride overlays live outside confirmed rides; explicit coordinator planning drafts can overlap and must be resolved before publication. Deferred local-day triggers protect every assignment writer, including solver/proposal paths. Coordinators gain operational authority through `can_manage_operations`; identity/department administration remains separate.

Publication computes comparisons for every current policy version belonging to the department with the pure TS policy engine, then passes the results and a freshly read database fingerprint to `publish_siddur`. The RPC validates complete score coverage and saves the comparison alongside the immutable final board snapshot in the same transaction. No new service, paid dependency, scheduler or edge function is introduced.


### One-way coordination continuation — 2026-09-07

Expanded merges use the existing proposal lifecycle with server-derived affected parties, request/ride freshness checks, and atomic all-party application. Driver cancellation retains orphaned passenger bookings; `claim_ride_driver` handles approved same-department volunteering with ride versions and driver locks. Coordinator-only buffer exceptions are persisted on rides; the car exclusion constraint prevents confirmed occupied-time overlap; explicitly marked private planning drafts are excluded until resolved. The browser displays pending combined bookings without mutating confirmed ones.

Excel export runs locally in the browser using an OpenXML workbook writer, with literal shared-string cells and no import path or additional runtime service. The export queries only the authorized department/week.


### Board-first publication and planning — 2026-09-07

The board is the default coordinator route. Publication atomically closes requests and confirms only selected Jerusalem dates, recording their cumulative visibility in `weeks.published_days`. Readiness and publication checks run on the server; unresolved requests require an explicit acknowledgement and remain pending. Physical collisions block their affected dates. Current member views enforce day visibility through RLS; full historical snapshots and whole-board policy scores remain coordinator-only.

Coordinator overlap planning uses `rides.planning_conflict` for private drafts and `ride_change_requests.is_planning` for private edits of published rides. The latter preserves the confirmed booking and creates no consent notifications. Normal member changes retain their existing consent flow. Same-day scheduling guards cover all database writers, with 23:59 allowed as the final endpoint. Reopening uses a publication fingerprint and preserves assignments and immutable history.

### Department route lookup (2026-09-08)
`destination-route` is a read-only Edge Function for catalog editors. Although gateway `verify_jwt` is disabled, the handler verifies the bearer token with Supabase Auth and invokes `can_manage_operations` using that token before any Google request. Department home and destination lookups use the caller's RLS context and require matching department IDs. Google Routes credentials remain in the function environment. The function requests only distance/duration, applies a 15-second timeout, and returns sanitized error codes. The browser previews estimates and uses its existing authorized catalog Save operation to persist them; there are no automatic or background billed lookups.

Active department context is device-local and keyed by account. Department IDs participate in catalog and operational query keys; switching remounts page forms. Explicit Siddur/board routes take precedence over the remembered context. User profiles, account inbox and application notification templates intentionally remain shared, while catalog and operational writes enforce department permissions in PostgreSQL.
