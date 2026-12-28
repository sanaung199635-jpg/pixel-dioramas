import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 游戏运行在 sandbox iframe（不透明源）里，加载模块 / 贴图 / fetch 都需要该响应头
const headers = { 'Access-Control-Allow-Origin': '*' }

export default defineConfig({
  base: './', // dist 可部署在任意子路径
  plugins: [react()],
  // 一次性预打包，避免开发时首次用到新依赖触发整页重载
  optimizeDeps: { entries: ['index.html', 'dev/viewer.html'], include: ['three', 'three/addons/postprocessing/Pass.js', 'gsap', 'idb', 'zustand', 'react', 'react-dom/client', 'react/jsx-dev-runtime', '@react-three/fiber', 'camera-controls', 'three-bvh-csg', 'three-mesh-bvh'] },
  server: { port: 5190, strictPort: false, headers, cors: true, watch: { ignored: ['**/public/games/**', '**/vendor/**', '**/tests/shots/**'] } },
  preview: { port: 5191, strictPort: false, headers },
  build: {
    target: 'es2022', chunkSizeWarningLimit: 1800,
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/](three|@react-three|three-)/ }, { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|zustand)/ }] } } },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as any)
