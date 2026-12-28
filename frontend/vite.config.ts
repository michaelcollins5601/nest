import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8786',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (req, incoming) => {
            if (incoming.headers.origin === 'http://127.0.0.1:5173')
              req.setHeader('origin', 'http://127.0.0.1:8786')
          })
        },
      },
    },
  },
})
