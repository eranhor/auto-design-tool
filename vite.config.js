import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/nsw-spatial': {
        target: 'https://portal.spatial.nsw.gov.au',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/nsw-spatial/, '')
      }
    }
  }
})
