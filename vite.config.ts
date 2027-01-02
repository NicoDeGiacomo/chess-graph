import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { sharedGraphsDevApi } from './server/viteDevApi.ts'

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), tailwindcss(), sharedGraphsDevApi()],
  build: {
    rollupOptions: isSsrBuild
      ? {}
      : {
          output: {
            manualChunks: {
              'chess': ['chess.js', 'react-chessboard'],
              'graph': ['@xyflow/react', '@xyflow/system', 'dagre'],
            },
          },
        },
  },
  test: {
    exclude: ['e2e/**', 'node_modules/**'],
    // jsdom exposes localStorage only on a non-opaque origin; set a real URL
    environmentOptions: {
      jsdom: { url: 'http://localhost/' },
    },
    // Node 25 and later have a global localStorage of their own. It shadows
    // jsdom's, doesn't work without --localstorage-file, and warns when read.
    execArgv: ['--no-experimental-webstorage'],
  },
}))
