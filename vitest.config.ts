import { defineConfig } from 'vitest/config'

// Pruebas automáticas. fake-indexeddb simula el almacenamiento del navegador.
export default defineConfig({
  test: {
    css: true, // estilo.test.ts lee las hojas de estilo
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
    include: ['src/**/*.test.ts'],
    env: { TZ: 'America/Lima' }, // la hora de Miky, para que las pruebas de fechas sean fijas
  },
})
