# Deploying FormJoe v2 on Lovable (hosting, domain, email)

GitHub is the source of truth. Lovable only hosts the app, runs Lovable Cloud (Supabase),
serves formjoe.com and sends email. Nothing below has been done yet: each step waits for
Stefan's go-ahead.

## 1. Connect the repo
1. Create a new, empty Lovable project ("FormJoe v2") in the workspace you want to bill.
2. Connect it to GitHub. Lovable syncs from the repo, and it will create or attach a repo,
   so pick `stefanpzhelyazkov-sudo/Formjoe`. If Lovable can only create a new repo, let it,
   then push this repo's `main` into it.
3. Add project knowledge: "Read AGENTS.md. Do not edit code; this project is maintained in GitHub."

## 2. Lovable Cloud (database + functions)
1. Enable Lovable Cloud.
2. Run the migrations in order:
   - `supabase/migrations/20261215000000_foundation.sql`
   - `supabase/migrations/20261215010000_app.sql`
3. Deploy the edge functions `public`, `staff`, `api` and `mcp`. Their JWT settings are in
   `supabase/config.toml`: public, api and mcp do their own auth; staff requires sign-in.
4. Secrets: `LOVABLE_API_KEY` (provided by Cloud, powers the AI), `RESEND_API_KEY`,
   `EMAIL_FROM`, `APP_URL=https://formjoe.com`.

## 3. Load Kitchen59
1. Sign up at `/app/login` with your email.
2. Run `supabase/seed/kitchen59.seed.sql` in the SQL editor. It creates the tenant `t_kitchen59`
   with the migrated catalog.
3. Make yourself the owner:
   `insert into tenant_members (tenant_id, user_id, role) select 't_kitchen59', id, 'owner' from auth.users where email = 'YOUR_EMAIL';`
4. In Settings, fill in the notify, kitchen and ops emails.
5. Ask the setup assistant to "Fill in every missing Bulgarian translation" and to re-add the
   drinks list.
6. Re-host photos: the migrated images still point at the legacy project's storage. Keep the
   legacy project alive until they are re-uploaded through the catalog editor.

## 4. Domain and email
1. Point formjoe.com to the new project. The legacy project currently holds it, so move it at cut-over.
2. Verify the sending domain for email (SPF/DKIM) in Resend or Lovable email.

## 5. Cut-over checklist
- [ ] `npm test` is green (50 tests) and `node scripts/e2e.ts <url>` passes against staging
- [ ] Test as a client from the setup assistant, then submit, and check the emails arrive once
- [ ] Confirm → kitchen and ops sheets arrive
- [ ] Move formjoe.com, then archive the legacy project once photos are re-hosted

## Local development (no Supabase needed)
    node scripts/dev-stack.ts                                   # in-memory API + real functions on :8787
    VITE_SUPABASE_URL=http://localhost:8787 VITE_SUPABASE_PUBLISHABLE_KEY=dev npx vite
    node scripts/e2e.ts                                         # 32 end-to-end checks
