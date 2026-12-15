# FormJoe

Conversational event booking for hotels and venues. A client describes the event in their own
words. FormJoe matches it to the venue's spaces, walks them through setup, food and drinks,
extras and rooms with a live price, and produces a priced, versioned offer. Kitchen and ops
sheets are generated from the same lines.

- `ARCHITECTURE.md`: how it works and the rules it never breaks
- `docs/API.md`: REST API, MCP server, embed
- `docs/DEPLOY.md`: Lovable hosting, database, domain, email; local dev
- `AGENTS.md`: rules for any AI agent touching this repo

    npm install
    npm test            # domain: pricing, flow, importer, patches, documents
    node scripts/dev-stack.ts & VITE_SUPABASE_URL=http://localhost:8787 VITE_SUPABASE_PUBLISHABLE_KEY=dev npx vite

<!-- sync probe 1951 -->
