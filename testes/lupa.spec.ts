// Lupa e zoom instantâneo (trechos da faixa de zoom): a lupa aumenta só um pedaço sem mexer a
// tela; o instantâneo entra e sai sem animação. Conferido pelos pixels da prévia, parada no mesmo instante.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DURACAO, abrirLuneta, type Ambiente } from './preparar'

test.describe.configure({ mode: 'serial' })

let amb: Ambiente
test.beforeAll(async () => { amb = await abrirLuneta() })
test.afterAll(async () => { await amb?.fechar() })

/** Leva a agulha para o instante `t` (clicando na régua; o mesmo t cai sempre no mesmo quadro). */
async function agulhaEm(t: number): Promise<void> {
  const regua = amb.janela.locator('.linha-tempo .regua')
  const caixa = (await regua.boundingBox())!
  await amb.janela.mouse.click(caixa.x + caixa.width * (t / DURACAO), caixa.y + 6)
  const lido = async (): Promise<number> => {
    const m = /(\d+):(\d+(?:\.\d+)?)/.exec((await amb.janela.locator('.transporte .tempo').textContent()) ?? '')
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
  }
  await expect.poll(async () => Math.abs((await lido()) - t)).toBeLessThan(0.2)
}

/** 40 × 24 pontos da prévia (soma de R, G e B), para comparar quadros. */
const amostra = (): Promise<number[]> => amb.janela.evaluate(() => {
  const c = document.querySelector('canvas.previa') as HTMLCanvasElement
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
  const out: number[] = []
  for (let j = 0; j < 24; j++) {
    for (let i = 0; i < 40; i++) {
      const k = (Math.floor(((j + 0.5) * c.height) / 24) * c.width + Math.floor(((i + 0.5) * c.width) / 40)) * 4
      out.push(d[k] + d[k + 1] + d[k + 2])
    }
  }
  return out
})
/** Fração dos pontos iguais (com folga de compressão) entre dois quadros. */
const iguais = (a: number[], b: number[]): number => a.filter((v, i) => Math.abs(v - b[i]) < 24).length / a.length
/** Espera a prévia redesenhar (ficar diferente de `antes`) e devolve a amostra nova. */
async function depoisDeMudar(antes: number[]): Promise<number[]> {
  let nova = antes
  await expect.poll(async () => { nova = await amostra(); return iguais(nova, antes) }).toBeLessThan(0.999)
  return nova
}
const edicao = (): { zooms?: { tipo?: string; instantaneo?: boolean }[] } => {
  try { return JSON.parse(readFileSync(join(amb.gravacao, 'edicao.json'), 'utf8')) } catch { return {} }
}

test('lupa: aumenta só o pedaço do cursor, sem mexer a tela; instantâneo: sai do zoom de uma vez', async () => {
  const { janela } = amb
  await janela.locator('.cartao-video').click()
  const bloco = janela.locator('.bloco-zoom').first()
  await expect(bloco).toBeVisible()
  await expect(janela.locator('canvas.previa')).toBeVisible()
  // Os zooms automáticos: clique em 1,5 s → trecho de ~0,8 a 3,1 s (o outro clique, em 4,2 s, começa depois de 3,5 s).
  await agulhaEm(2)
  await janela.waitForTimeout(800)
  const comZoom = await amostra()

  // Vira lupa: a tela volta ao tamanho normal e só um círculo aumenta.
  await bloco.click()
  await janela.getByRole('radio', { name: 'Lupa' }).click()
  await expect(bloco).toHaveClass(/bloco-lupa/)
  const comLupa = await depoisDeMudar(comZoom)
  await expect.poll(() => edicao().zooms?.[0]?.tipo).toBe('lupa')

  // Volta a ser zoom, instantâneo; 0,2 s depois do fim do trecho ele já saiu (com a animação, ainda não).
  await janela.getByRole('radio', { name: 'Zoom' }).click()
  await janela.getByRole('button', { name: 'Instantâneo' }).click()
  await expect(janela.getByRole('button', { name: 'Instantâneo' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => edicao().zooms?.[0]?.instantaneo).toBe(true)
  await agulhaEm(3.3)
  await janela.waitForTimeout(800)
  const instantaneo = await amostra()
  await janela.getByRole('button', { name: 'Instantâneo' }).click()
  const animado = await depoisDeMudar(instantaneo)

  // Sem o trecho, para comparar.
  await janela.getByRole('button', { name: 'Apagar zoom' }).click()
  const semZoom33 = await depoisDeMudar(animado)
  await agulhaEm(2)
  await janela.waitForTimeout(800)
  const semZoom2 = await amostra()

  // Lupa: quase tudo igual ao quadro sem zoom (a tela não andou), mas não tudo (o círculo).
  expect(iguais(comLupa, semZoom2)).toBeGreaterThan(0.6)
  expect(iguais(comLupa, semZoom2)).toBeLessThan(0.99)
  expect(iguais(comZoom, semZoom2)).toBeLessThan(iguais(comLupa, semZoom2) - 0.2)
  // Instantâneo: depois do fim já é o quadro sem zoom; o animado ainda está saindo.
  expect(iguais(instantaneo, semZoom33)).toBeGreaterThan(0.95)
  expect(iguais(animado, semZoom33)).toBeLessThan(0.8)
})

test('nenhum erro no console', async () => {
  expect(amb.errosConsole.filter((e) => !/127\.0\.0\.1:9|ERR_CONNECTION_REFUSED|Failed to fetch/.test(e))).toEqual([])
})
