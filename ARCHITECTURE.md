# FormJoe v2 — Architecture

FormJoe is a multi-tenant SaaS. A client describes their event in their own words, and the AI turns that into a priced, confirmable offer for a hotel or event venue.

## Principles

1. **The AI never does math.** The LLM interprets the brief and decides which UI step to show next. Every price comes from the deterministic pricing engine in `backend/_shared/domain/`, which is covered by tests.
2. **The conversation uses real UI.** Each assistant turn is text plus at most one typed UI block (`space_carousel`, `setup_picker`, `fnb_picker`, `extras_picker`, `rooms_picker`, `offer_summary`). The components are designed and fixed, and the AI only chooses one and fills it.
3. **There is one domain, used everywhere.** The browser, the edge functions, the public API and the MCP server all import the same pure TypeScript domain.
4. **Tenant isolation lives in the database.** RLS keys every staff read and write on `tenant_members`. Public traffic never touches tables directly.
5. **Every client-facing string is bilingual.** Localized text is stored as `{en, bg}`, and the language switcher works from the first screen.

## Stack

| Layer | Choice |
|---|---|
| Web app | Lovable's TanStack Start template (Vite, React, Tailwind v4). The FormJoe UI is a client-only app under `src/formjoe`, mounted by `src/routes/$.tsx` |
| Homepage | `/` is the public marketing page (`src/routes/index.tsx`, `src/formjoe/site`), rendered on the server. Its buttons lead to `/app/signup` and `/app/login`. English only for now |
| Before launch | Sign-up is closed (`src/formjoe/lib/launch.ts`, `SIGNUP_OPEN`). Visitors leave their contact and venue details through `POST /fn/public/waitlist`, kept in the table `waitlist` (server only). Team invites still work; testers open `/app/signup?early=joe` once |
| Data | Supabase Postgres (Lovable Cloud), RLS |
| Server | Web-standard handlers in `backend/`, served as same-origin server routes at `/fn/*` (`src/routes/fn.$.tsx`) on Lovable's hosting |
| AI | Tool-calling LLM inside the `converse` edge function. It sees only the catalog, the selection so far and typed tools, and never sees prices it could misquote. |
| Hosting, domain, email | Lovable (formjoe.com) |
| Source of truth | GitHub. Lovable syncs from it. Code is written here, not in the Lovable editor. |

## Surfaces

| Surface | Who | Entry |
|---|---|---|
| Private client link | A client invited by staff | `formjoe.com/{tenant}/i/{token}` |
| Public link | Anyone, from the venue's website or socials | `formjoe.com/{tenant}` |
| Embed | Widget on a venue website | `<script src="formjoe.com/embed.js" data-venue="…">` → iframe of the public link; origins allow-listed per tenant |
| Staff app | Owner, managers, sales | `formjoe.com/app` — inquiries, catalog editor, team, API keys |
| REST API | Venue's own systems | `/fn/api/v1/*`, API key per tenant (hashed) |
| MCP server | AI agents (Claude, ChatGPT…) | `/fn/mcp`. Tools include `search_spaces`, `check_availability`, `price_event` and `create_inquiry`. |

## Client flow (conversational)

1. **Basics.** Name, email, date, guest count and language. One compact card.
2. **Brief.** "Describe your event." Free text, voice later.
3. **Match.** The AI extracts the requirements (type, time window, setup, F&B intents and budget hints). Hard filters run on capacity per setup, time window, event type and date. The AI writes a one-line "why this fits" for each candidate. The result is a **space carousel** of 2–3 photos per hall.
4. **Shape.** The client picks a setup with photos, then F&B, defaulted from the brief and then refined, then extras and rooms. A running total is always visible.
5. **Offer.** An immutable, versioned offer with a PDF, emailed to the client and the venue.
6. **Staff confirm.** Kitchen and ops sheets are generated from the same offer lines, so they can never diverge from it.

## Repository layout

```
src/formjoe/                 the FormJoe UI: client flow, staff app, offer page
src/routes/                  TanStack routes: $.tsx (UI), fn.$.tsx (server API), __root.tsx
backend/
  _shared/domain/            pure TS: types, money, pricing engine, flow, patches, documents (+ tests)
  _shared/                   store, AI, email, concierge, setup assistant, workflows
  public/ staff/ api/ mcp/   request handlers behind /fn/<name>
db/migrations/               SQL schema + RLS (applied to Lovable Cloud)
db/seed/                     Kitchen59 catalog, imported from legacy FormJoe
scripts/                     legacy import, seed tools, dev stack, end-to-end check
```

## Status

- [x] Phase 1: foundation — domain types, multi-tenant schema and RLS, Kitchen59 legacy import
- [x] Phase 2: pricing engine — reproduces two real Kitchen59 offers line by line (Oct 2026)
- [x] Phase 3: venue setup assistant + catalog editor (conversational onboarding: upload menu/photos → AI proposes → venue confirms; "test as a client")
- [x] Phase 4: conversational client flow
- [x] Phase 5: offer, PDF, emails, kitchen/ops sheets
- [x] Phase 6: API, MCP, embed (built). Lovable hosting/domain/email cut-over: see docs/DEPLOY.md — pending your go-ahead
- [x] Phase 7: catalog data model — locations (sites), space size/features/floor plan, venue-defined service
      categories, packages (one price, components listed at zero), price periods (± % or fixed hall hire by
      date/weekday/space) and closed dates. Migration `20261216000000_phase7_catalog.sql`.
- [x] Phase 8: Rules & memory — venues write or upload their rules; the AI proposes structured drafts
      (`backend/_shared/rules-brain.ts`), staff approve them on /app/rules, and `domain/rules.ts` applies
      them deterministically: pricing (surcharges, ±%, minimum spend), availability (block, lead time,
      latest end), requirements (auto-added services, required F&B), client recommendations, offer terms
      and assistant guidance. Every change is kept in `rule_events`. Migration `20261217000000_phase8_rules.sql`.
- [x] Phase 9: setup v2 — 9-step wizard where every step explains why it matters, what clients see and
      one tip; "start from your website" prefills the venue step; halls, food & drinks and services can be
      filled from the website (page + relevant same-site pages, photos), photos or PDFs through the setup
      assistant with staff approval; locations in the halls step; services, packages and rooms in one step;
      a House rules step. `backend/_shared/site-reader.ts` only fetches public http(s) addresses.
- [x] Phase 10: client links & offers — the client starts by describing the event (or answers a few guided
      questions); date, time and guests are read from the description. Staff links have a label, expiry,
      personal note, preset halls/package, open tracking, revoke/restore/archive/extend/duplicate (send a
      client several options). Offers expire, are marked viewed, and the client can accept (typed name),
      ask for changes, or reopen and change it themselves. Optional invoicing details at review.
      Migration `20261218000000_phase10_links_crm.sql` (also covers Phase 11 and the plan/trial columns).
- [x] Phase 11: CRM — contacts and companies created from submissions (deduped by email / company name),
      client page with all requests and links, company invoicing details, timeline of every event plus
      team notes, calls and tasks (`activities`), pipeline by stage (`domain/crm.ts stageOf`) with value,
      win rate, lost reasons and open tasks.
- [x] Phase 12: launch — branded bilingual email templates (`domain/emails.ts`: link, offer accepted, event
      confirmed, staff notices), Bulgarian completeness test, offer/link validity settings, plan and trial
      status (`domain/billing.ts`, Plan and billing page; nothing is locked when a trial ends).
      Needs the owner: Resend key + sender domain, Stripe for paid plans, formjoe.com DNS (docs/DEPLOY.md).
- [x] 2026-12-19 (owner's decisions): anyone on the team can write and approve rules. Sites share one
      catalog; a site can re-price an item or stop selling it there (`location_overrides`, `domain/sites.ts`).
      Migration `20261219000000_fees_sites_rules.sql`.
- [x] 2026-12-20 Fees (`domain/fees.ts`, table `fees`, Catalog → Fees): charges the venue decides on, separate
      from services. Name chosen by the venue; a percentage (any value, of F&B / hall hire / services / rooms /
      everything) or a fixed amount per event / guest / hour / hour after a time; automatic when its
      conditions match (halls, sites, event types, weekdays, dates, guests, times; empty = every event) or
      only when the team adds it to an event. On a request the team adds a fee or waives an automatic one
      (`POST staff/inquiries/:id/fees`). Clients never choose fees. A venue may have none. Charge-type rules
      (surcharge / percent) are gone: the rules assistant saves such sentences as fees, switched off.
      Migration `20261220000000_fees.sql` (schema only) creates `fees`; `20261221000000_drop_unused_columns.sql`
      drops extras.percent / extras.added_by / spaces.service_fee_percent after that code is live. `db/reset.sql` empties every table
      (kept schema) for a fresh start; it is run by hand, never as a migration.
    - **Setups** are venue-wide layouts (`setup_styles`: name, description) switched on per hall
      (`space_setups`: capacity, optional minimum guests, note, photo). Nothing is pre-made: the hall
      editor offers one-tap suggestions (`staff/setups.tsx`) and "create your own". Under a setup's
      minimum the price check raises `below_setup_min_guests`. Migration `20261222000000_setups.sql`
      (additive) adds the columns and stops `create_tenant` from seeding setups. Ids the setup assistant
      invents for new entities are replaced by unique ones in `applyPatch` (ids are global across venues).
    - **Client links with a purpose:** a link says what the client may choose (`link_options.purpose`:
      hall, fnb, services, rooms → `scope`). Details the team filled in are not asked again
      (`startAtTask`), and the client is greeted by the sender (`linkGreeting`). A link can add to an
      existing event (`link_options.parentInquiryId`): on submit the chosen parts replace those parts of
      that event (`mergeIntoEvent`), it gets a new offer version, and the link is archived. Links live
      in Clients (tab "All links"); `/app/links` redirects there.
    - **Uploads** (`staff/uploads.tsx`) are read one file at a time in the browser: text PDFs locally
      (pdf.js), photos and scanned pages shrunk to JPEG and read by `POST staff/setup/read`. Only text
      reaches `setup/turn` and `rules/parse`, so requests stay small and each file reports its own result.
    - **Import review** (`staff/proposal.tsx`): a proposal's new ids are fixed once (`scopePatch`), so the
      browser previews exactly what the server will save. Each item shows its facts and destination;
      staff untick, or correct an item in the normal editor (`Editor` with `onSubmit`) before applying
      (`setup/apply` takes `keep` and `edits`). Applying stores `patch.undo` (state before);
      `POST staff/setup/undo` puts it back. Onboarding files are remembered on the device across steps
      (`useUploads(…, { remember })`) and each step's instruction takes only its own part.
      Before proposing, each step picks its part out of every file (`POST staff/setup/extract`, long files
      read in parallel pieces, cached per file and step), so the proposal works from short text and stays
      well inside time limits. Items Joe proposes for another step start unticked.

## Pricing order (hall hire)

weekday rule rent or base pricing (flat / hourly with tiers and minimum) → price period on top
(percent multiplies, fixed replaces; the last matching period wins) → zero if the chosen package includes hall hire.
Venue rules come last: required services are added before pricing; pricing rules add lines to
`fees` after everything else (fees included), each computed from the lines before any rule, so
rules never compound. Only `active` rules count; drafts can be tried on /app/rules → "Try a booking".
Closed dates raise `date_unavailable`; the shortlist shows the reason and offers other spaces.
Packages: one `package` line (per person × guests, or flat); included menus, per-guest item quantities and
one of each included service are listed at zero; anything above that is charged normally.
Fees come after rooms: each is computed from the lines before any fee (no compounding); a percentage fee
is `value`% of the net of its base (fnb / space incl. package / extras / rooms / all). Rules come after
fees and only add minimum-spend top-ups. The
catalog used for pricing is `catalogAt(catalog, site of the hall)`: site price changes and hidden items applied.

## Catalog rule

Nothing in the catalog is a preset. F&B categories, setups, event types, extras and rooms are all
tenant data — created, renamed, reordered and deleted by the venue. Code never branches on a
category's name or id; behaviour comes from `presentation` and explicit flags only.

## Notifications (per venue)
Each venue decides who gets which team email in Settings → Notifications, stored in `tenants.notifications` (`20261229000000_notifications.sql`). Kinds and rules live in `domain/notices.ts`: new request, client accepted or asked for changes, change request, function sheet, operations checklist. Each has on/off, "whoever handles the request" (`inquiries.assigned_to`), everyone on the team, chosen members and outside addresses. Empty settings start from the old `notify_emails` / `kitchen_emails` / `ops_emails` lists, and a request nobody handles yet goes to the whole team. `noticeTo()` in `workflows.ts` resolves the addresses. Client emails are sent as "{venue} via FormJoe" (`fromName`, the address stays `EMAIL_FROM`), replies go to the person handling the request. Team emails use FormJoe's look (`teamCard`, `formjoeLayout`) in the venue's language.

## Team: two access levels
Everyone on a venue's team sees and works every request (inquiries RLS is `is_member`). Access is chosen per invite and changed by the account owner on the Team page (`staff/team/role`):
- **Editor** (`manager`, and the owner): everything, including the setup (catalog, Setup assistant, Terms & rules, Settings, API) and inviting people.
- **Sales** (`sales`): inquiries, pipeline, clients, links, offers, change requests and confirming events. The catalog is view-only; setup pages are hidden (`staff/access.ts`) and refused by the server (`EDITORS` in `backend/staff/handler.ts`) and the database (catalog, rules, fees, tenants, setup_messages write policies are owner/manager; `20261228000000_team_access.sql`).
The **account owner** (`role = 'owner'`) also removes people, changes access, hands the account over (`staff/team/transfer`) and manages API keys.
Invites (`tenant_invites`): `staff/team/invite { email, role }` emails a FormJoe-branded invite (`inviteEmail` in `domain/emails.ts`) when Resend is set up, and the Team page copies the link otherwise. `staff/team/resend-invite` sends it again and extends it by 14 days. An invite only works for its email (`accept_invite` checks the signed-in email) and never lowers an owner. The sign-in page reads `GET /fn/public/invite/{token}` to greet the person, and Google sign-in returns to the invite. If the link is lost on the way, `staff/account/close-unused` sees the pending invite and sends them back to it instead of the launch list.
Names and emails come from sign-in accounts through `staff/team` (auth admin); the UI reads them via `useTeam()` in `staff/people.tsx`. Each request has one handler (`inquiries.assigned_to`): staff links start with their creator, public requests start unassigned, and Take over / Hand to (`staff/inquiries/:id/assign`) is logged on the timeline.

## Terms & rules (one onboarding step)
Onboarding has 8 steps; "Terms & rules" replaced the separate Terms and House rules steps (a saved step `rules` resumes at `terms`).
- **Standard terms** (`policies`): rich-text body per language (allowlisted HTML, `domain/richtext.ts`, also applied when the offer prints), a default deposit (`deposit_percent`, `deposit_due_days` — empty = on acceptance, `balance_days_before`) and `source` (starter draft / typed / taken from a file). "Fill in from my files" calls `staff/rules/terms` (`termsFromFiles`), which drafts the body and deposit; nothing is saved until staff save.
- **Deposits**: `depositFor()` in `domain/rules.ts` takes the first active `deposit` rule whose scope matches, else the terms' default. The offer prints `depositLine()` under the total ("Deposit 50% = €X, due on acceptance · Balance €Y due N days before the event"); the request page shows the same, and each offer version saves it in `policy_snapshot.deposit`.
- **Guided rule builder** (`staff/rule-builder.tsx`): the kinds of rules with examples; tapped examples go to the text Joe reads, and are ticked once a rule's `source.text` contains them. "Set it up myself" opens the rule form with that type.
- **Reply language**: Joe answers in the language staff typed (`replyLanguage()`); with only files, English.

## Catalog polish
- **Packs are items** (`unit: 'pack'`, `portionQty` = pieces in it, contents in the description, which prints on the offer line and the kitchen sheet). Set menus are per person only. Old `per_pack` menus show a "Turn them into items" banner on Food and drinks (`domain/packs.ts` → `packMenuToItem`); a pack the setup assistant reads from a file is saved as an item.
- Staff screens say **Hotel accommodation** for rooms (clients already see "Accommodation").
- Room **amenities** are chips with suggestions (`staff/amenities.tsx`); still stored one per line per language.
- **Icons** are drawn line icons stored by key (`ui/icons.tsx`); older emoji show as the matching drawn icon.
- Fields that need it have an ⓘ explanation (`Info`, and the `info` prop on Label and the field components). Packages have "See an example" with a one-tap draft (`staff/package-example.tsx`).

## Client journey: browse first, Joe one line away, request a change
- **Builder view (default).** After the one-line brief the client builds the event in sections (tabs: Details, Venue, Food & drinks, Services, Accommodation, Send). Joe's latest line sits above the section; one nudge per section (`nudgeFor` in `domain/upsell.ts`) offers a one-tap add or a jump; "Tell Joe" takes changes in words; "Open the chat" shows the whole conversation (stored per link in localStorage). Scoped links show the personal greeting as a banner and open on their section.
- **Send.** The last section shows the whole offer, the deposit, the terms and what happens next; the button names the venue. After sending: who has it (handler or the link's sender), the date hold (`tenants.date_hold_days`) and the answer time (`tenants.response_hours`), both set in Settings.
- **After sending, no editing.** The client requests a change on the offer page: in words, or by adjusting a copy in the builder (`?change=1`, which stays on their device until sent). `requestChange` stores the note, the proposed selection, lines, totals and a diff (`domain/offer-diff.ts`) in `offers.client_response` and emails the team the difference plus the proposed offer. On the request page the team approves it (`approveChange`: next version, emailed) or marks it answered.
