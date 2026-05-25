import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          mantine: ['@mantine/core', '@mantine/hooks', '@mantine/notifications'],
          recharts: ['recharts', '@mantine/charts'],
          vendor: ['react', 'react-dom', 'react-router-dom', 'socket.io-client']
        }
      }
    }
  },
  server: {
    allowedHosts: [
      'localhost',
      '.trycloudflare.com',
      'fractal.qzz.io',
    ],
    cors: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
      },
      '/join': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/extension': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    }
  }
})
