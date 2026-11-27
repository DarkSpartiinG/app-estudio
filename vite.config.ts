import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base relativa: la app funciona igual en la laptop y publicada en GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react()],
})
