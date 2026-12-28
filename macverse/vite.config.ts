import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' 让 dist 可以部署在任意子路径
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5188, strictPort: false },
  preview: { port: 5189, strictPort: false },
  build: { target: 'es2022', chunkSizeWarningLimit: 1600 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as any)
