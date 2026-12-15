# Rules for any AI agent working in this repo (including the Lovable agent)

GitHub is the source of truth. Lovable is used for **hosting, domain, Lovable Cloud (Supabase) and email** only.

- Do NOT refactor, restyle or "improve" code from the Lovable editor. Do not regenerate files.
- Do NOT edit `supabase/functions/_shared/domain/**`. It is the tested pricing and catalog core.
- Money is integer cents everywhere. Never introduce float prices.
- Every client-facing string must exist in both `en` and `bg`.
- Run `npm test` before every commit. Never commit with failing tests.
- Read `ARCHITECTURE.md` before making any change.
