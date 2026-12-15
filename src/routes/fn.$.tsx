import { createFileRoute } from "@tanstack/react-router";

/**
 * FormJoe server API, same origin as the app:
 *   /fn/public/…  client flow (no auth; inquiry token)
 *   /fn/staff/…   staff actions (Supabase JWT)
 *   /fn/api/v1/…  REST API (API key)
 *   /fn/mcp       MCP server (API key)
 * The handlers are plain Web Request → Response functions in /server, loaded on demand so
 * none of that code ships to the browser.
 */
const loaders = {
  public: () => import("../../backend/public/handler.ts"),
  staff: () => import("../../backend/staff/handler.ts"),
  api: () => import("../../backend/api/handler.ts"),
  mcp: () => import("../../backend/mcp/handler.ts"),
} as const;

async function dispatch({ request }: { request: Request }): Promise<Response> {
  const name = new URL(request.url).pathname.split("/")[2] as keyof typeof loaders;
  const load = loaders[name];
  if (!load) return new Response(JSON.stringify({ error: { code: "not_found", message: "Not found." } }), { status: 404, headers: { "content-type": "application/json" } });
  // Links in emails point at the site that served the request unless APP_URL is set.
  if (!process.env["APP_URL"]) process.env["APP_URL"] = new URL(request.url).origin;
  const { handler } = await load();
  return handler(request);
}

export const Route = createFileRoute("/fn/$")({
  server: {
    handlers: { GET: dispatch, POST: dispatch, PATCH: dispatch, DELETE: dispatch, OPTIONS: dispatch },
  },
});
