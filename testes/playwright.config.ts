import { defineConfig } from '@playwright/test'

// Testes do app de verdade (Electron), rodando o build de produção (out/).
// Uso: npm run teste   (faz o build antes)
export default defineConfig({
  testDir: '.',
  timeout: 240_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [['list']],
  outputDir: '../node_modules/.cache/testes-luneta'
})
