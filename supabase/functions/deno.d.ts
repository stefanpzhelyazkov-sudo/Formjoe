// Minimal Deno globals so the functions typecheck under tsc (they run on Deno).
declare const Deno: {
  serve(handler: (req: Request) => Response | Promise<Response>): unknown
  env: { get(name: string): string | undefined }
}
