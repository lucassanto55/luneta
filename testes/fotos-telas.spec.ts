// Fotos das telas principais (tela inicial, editor em cada aba, exportar e a barrinha), para comparar
// mudanças de visual. Só roda com FOTOS=<pasta>; `npm run teste` pula. Prefixo opcional: FOTOS_PREFIXO.
// Uso: npx electron-vite build && FOTOS=C:\caminho npx playwright test -c testes fotos-telas
import { test } from '@playwright/test'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { abrirLuneta } from './preparar'

const PASTA = process.env.FOTOS ?? ''
const PREFIXO = process.env.FOTOS_PREFIXO ?? ''

test.skip(!PASTA, 'só roda com FOTOS=<pasta>')

test('fotos das telas principais', async () => {
  mkdirSync(PASTA, { recursive: true })
  const foto = (nome: string): string => join(PASTA, `${PREFIXO}${nome}.png`)
  const amb = await abrirLuneta(undefined, { comCamera: true, args: ['--force-device-scale-factor=2'] })
  const { janela } = amb
  try {
    // Tamanho pela própria janela (o setViewportSize do Playwright volta a escala para 1).
    await amb.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
    await janela.locator('.cartao-video').waitFor()
    await janela.waitForTimeout(1200)
    await janela.screenshot({ path: foto('01-inicio') })

    await janela.locator('.mais-cartao').first().click()
    await janela.waitForTimeout(300)
    await janela.screenshot({ path: foto('02-inicio-menu') })
    await janela.keyboard.press('Escape')
    await janela.mouse.click(5, 450)

    await janela.locator('.cartao-video').click()
    await janela.locator('canvas.previa').waitFor()
    await janela.waitForTimeout(1500)
    const abas = janela.getByRole('tab')
    const nomes = await abas.allTextContents()
    for (let i = 0; i < nomes.length; i++) {
      await abas.nth(i).click()
      await janela.waitForTimeout(1500)
      await janela.screenshot({ path: foto(`1${i}-editor-${nomes[i].trim().toLowerCase()}`) })
    }

    await janela.locator('button[aria-expanded]', { hasText: 'Exportar' }).click()
    await janela.getByRole('dialog', { name: 'Exportar vídeo' }).waitFor()
    await janela.waitForTimeout(1500)
    await janela.screenshot({ path: foto('20-exportar') })

    // A barrinha é a mesma página com #barra (numa janela própria durante a gravação).
    await janela.evaluate(() => { location.hash = 'barra'; location.reload() })
    const barra = janela.locator('.barra-gravacao')
    await barra.waitFor()
    await janela.evaluate(() => { document.body.style.width = '318px' }) // largura da janela da barrinha
    await janela.waitForTimeout(500)
    await barra.screenshot({ path: foto('30-barra') })
  } finally {
    await amb.fechar()
  }
})

test('fotos do juntar gravações', async () => {
  mkdirSync(PASTA, { recursive: true })
  const foto = (nome: string): string => join(PASTA, `${PREFIXO}${nome}.png`)
  const amb = await abrirLuneta(undefined, { comCamera: true, args: ['--force-device-scale-factor=2'] })
  const { janela } = amb
  try {
    // Mais duas gravações (cópias da de teste) para ter o que juntar.
    const base = dirname(amb.gravacao)
    for (const [i, nome] of ['2026-01-15_11-00-00', '2026-01-15_12-00-00'].entries()) {
      cpSync(amb.gravacao, join(base, nome), { recursive: true })
      const p = JSON.parse(readFileSync(join(base, nome, 'projeto.json'), 'utf8'))
      writeFileSync(join(base, nome, 'projeto.json'), JSON.stringify({ ...p, criadoEm: `2026-01-15T1${4 + i}:00:00.000Z` }))
    }
    writeFileSync(join(base, 'organizacao.json'), JSON.stringify({
      categorias: [], categoriaDe: {}, tituloDe: { '2026-01-15_10-00-00': 'Aula 3 · parte 1', '2026-01-15_11-00-00': 'Aula 3 · parte 2', '2026-01-15_12-00-00': 'Aula 3 · parte 3' }
    }))
    await amb.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
    await janela.reload()
    await janela.locator('.cartao-video').first().waitFor()
    await janela.waitForTimeout(1200)
    await janela.screenshot({ path: foto('40-juntar-botao') })
    await janela.getByRole('button', { name: 'Juntar gravações' }).click()
    await janela.getByRole('button', { name: 'Aula 3 · parte 1' }).click()
    await janela.getByRole('button', { name: 'Aula 3 · parte 2' }).click()
    await janela.mouse.move(5, 450)
    await janela.waitForTimeout(600)
    await janela.screenshot({ path: foto('41-juntar-escolha') })
    await janela.getByRole('region', { name: 'Juntar gravações' }).getByRole('button', { name: 'Juntar' }).click()
    await janela.getByRole('dialog', { name: 'Juntar num vídeo só' }).waitFor()
    await janela.waitForTimeout(600)
    await janela.screenshot({ path: foto('42-juntar-ordem') })
    await janela.getByRole('button', { name: /^Juntar 2 gravações/ }).click()
    await janela.locator('.andamento-juntar').waitFor()
    await janela.waitForTimeout(150)
    await janela.screenshot({ path: foto('43-juntar-andamento') })
    await janela.locator('canvas.previa').waitFor({ timeout: 120_000 })
    await janela.waitForTimeout(1500)
    await janela.screenshot({ path: foto('44-juntar-editor') })
  } finally {
    await amb.fechar()
  }
})
