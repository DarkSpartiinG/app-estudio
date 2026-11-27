import { defineConfig } from 'vitest/config'

// Pruebas automáticas. fake-indexeddb simula el almacenamiento del navegador.
export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
    include: ['src/**/*.test.ts'],
  },
})
