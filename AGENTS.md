<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

# FormJoe rules (for any AI agent, including Lovable's)

GitHub `stefanpzhelyazkov-sudo/Formjoe` is the source of truth. FormJoe's code is written
there and imported into Lovable. Lovable hosts it, runs Lovable Cloud and serves the domain.

- Do NOT refactor, restyle, regenerate or "improve" FormJoe code from the Lovable editor.
- Do NOT edit `backend/_shared/domain/**`. It is the tested pricing and catalog core.
- Money is integer cents everywhere. Never introduce float prices.
- Every client-facing string must exist in both `en` and `bg`.
- `bun run test` must pass before any commit (109+ tests).
- The database schema lives in `db/migrations/` (already applied in Lovable Cloud).
- Read `ARCHITECTURE.md` before making any change.

Files owned by the Lovable template and kept as Lovable generates them: `src/router.tsx`,
`src/server.ts`, `src/start.ts`, `src/lib/*`, `src/integrations/supabase/*`,
`src/components/ui/*`, `src/test/setup.ts`, `.env`, `supabase/config.toml`, `drizzle/*`.
