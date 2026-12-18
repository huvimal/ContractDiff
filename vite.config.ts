import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** The page may load only its own files and may contact nobody. The policy sits in the page so it holds on any host. */
const POLICY = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'"
const policy: Plugin = {
  name: 'policy', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }],
}

export default defineConfig({ plugins: [react(), policy], base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1500 } })
