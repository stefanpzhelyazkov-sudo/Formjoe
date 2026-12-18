# Deploying FormJoe on Lovable

GitHub (`stefanpzhelyazkov-sudo/Formjoe`) is the source of truth. The Lovable project
"formjoe v2" (id `a17ac56b-050f-4f79-ba6f-4d1f420ecf4e`, Kitchen59 workspace)
hosts it on Lovable's TanStack Start template with Lovable Cloud.

## How code gets into Lovable

The repo is laid out as an overlay on Lovable's template. To import a commit, the Lovable agent:
1. Downloads `https://codeload.github.com/stefanpzhelyazkov-sudo/Formjoe/tar.gz/<commit>`.
2. Copies every file into the project, overwriting existing ones, but never touches:
   `.env`, `bun.lock`, `.lovable/`, `supabase/`, `drizzle/`, `drizzle.config.ts`,
   `src/integrations/`, `src/lib/`, `src/router.tsx`, `src/server.ts`, `src/start.ts`,
   `src/components/`, `src/hooks/`, `src/test/`, `src/routeTree.gen.ts`.
3. Removes the template's `src/routes/index.tsx` placeholder only if the import provides one
   (it does).
4. Runs `bun install`, `bun run test` and `bun run build`, then commits.

## Lovable Cloud (already done on 2026-12-15)
- Schema: `db/migrations/*.sql` applied directly. Tables, RLS, RPCs, `catalog-media` bucket.
- Kitchen59 catalog loaded from `db/seed/kitchen59.rows.json`.
- `LOVABLE_API_KEY` enabled (AI gateway).

## Live
- Published at https://formjoe-v2.lovable.app (client flow: `/kitchen59`, staff: `/app`, API: `/fn/api/v1`, MCP: `/fn/mcp`).
- Synced commit `3575878` (Lovable commit `b2f45b8`): 51 tests and the build pass in Lovable. A live smoke test
  ran a real AI brief: it extracted the conference, theatre setup and catering, and the Green Room came first.

## Still to do
- [ ] Secrets: `RESEND_API_KEY`, `EMAIL_FROM` (e.g. `Kitchen59 Events <events@formjoe.com>`), `APP_URL`.
- [ ] Sign up at `/app/login`, then make yourself owner:
      `insert into tenant_members (tenant_id, user_id, role) select 't_kitchen59', id, 'owner' from auth.users where email = 'YOU';`
- [ ] Settings: notify, kitchen and ops emails.
- [ ] Setup assistant: "Fill in every missing Bulgarian translation", then re-add the drinks list.
- [ ] Re-upload photos (they still point at the legacy project's storage).
- [ ] Move formjoe.com from the legacy project: in the old Lovable project, Settings → Domains → remove
      formjoe.com; in "Formjoe v2", Settings → Domains → Connect domain → formjoe.com (and www). Lovable shows
      the A / TXT records; update them at the registrar and wait for verification. Then set `APP_URL=https://formjoe.com`.
- [ ] Email: create a Resend account, add and verify the sending domain (formjoe.com: SPF, DKIM records at the
      registrar), add `RESEND_API_KEY` and `EMAIL_FROM` as Lovable secrets. Until then emails are only logged.
      Emails sent: client link, offer (client + venue), offer accepted (client + venue), changes requested (venue),
      event confirmed (client), kitchen sheet, ops checklist.
- [ ] Paid plans: connect Stripe in Lovable once prices are decided. Until then the Plan and billing page shows
      the trial and a contact address; change a venue's plan with `update tenants set plan = 'pro' where id = '…'`.

## Local development
    bun install
    node scripts/dev-stack.ts      # in-memory database + auth stub on :8787 (Kitchen59 seeded)
    SUPABASE_URL=http://localhost:8787 SUPABASE_SERVICE_ROLE_KEY=dev-service SUPABASE_PUBLISHABLE_KEY=dev \
    VITE_SUPABASE_URL=http://localhost:8787 VITE_SUPABASE_PUBLISHABLE_KEY=dev bunx --bun vite dev --host 127.0.0.1
    FN_BASE=http://127.0.0.1:5173/fn node scripts/e2e.ts   # 55 end-to-end checks
Local runs need the Lovable template files listed above; see the Lovable project.
