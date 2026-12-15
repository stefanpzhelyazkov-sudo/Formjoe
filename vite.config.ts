import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The pure domain (catalog types, pricing engine, importers) lives under
// supabase/functions/_shared/domain so the browser app AND the edge functions
// (AI orchestrator, public API, MCP server) run the exact same code.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@domain': fileURLToPath(new URL('./supabase/functions/_shared/domain', import.meta.url)),
    },
  },
  test: {
    include: ['supabase/functions/_shared/**/*.test.ts', 'src/**/*.test.ts'],
  },
})
