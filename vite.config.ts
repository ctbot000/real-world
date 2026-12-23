import { defineConfig } from 'vite'
export default defineConfig({ base: '/real-world/', build: { target: 'es2023', chunkSizeWarningLimit: 1300 }, server: { port: 5199, strictPort: true }, worker: { format: 'es' } })
