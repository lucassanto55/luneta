// Gravar só uma janela e esconder os ícones da área de trabalho. A janela gravada é uma janela de
// teste aberta pela própria Luneta (nenhum programa de quem roda os testes é mexido).
import { expect, test } from '@playwright/test'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { abrirLuneta, inspecionar, type Ambiente } from './preparar'

test.describe.configure({ mode: 'serial' })

let amb: Ambiente
test.beforeAll(async () => { amb = await abrirLuneta() })
test.afterAll(async () => { await amb?.fechar() })

test('lista as janelas abertas sem as da própria Luneta', async () => {
  const lista = await amb.janela.evaluate(() => window.api.listarJanelas())
  expect(Array.isArray(lista)).toBe(true)
  for (const j of lista) {
    expect(j.hwnd).toMatch(/^\d+$/)
    // Minimizada não tem miniatura (o Windows não desenha); as outras têm.
    if (j.minimizada) expect(j.miniatura).toBeNull()
    else expect(j.miniatura).toMatch(/^data:image\/jpeg;base64,/)
  }
  // As janelas desta Luneta não aparecem (outra Luneta instalada e aberta pode aparecer: é outro programa).
  const minhas = await amb.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.getNativeWindowHandle().readBigUInt64LE(0).toString()))
  expect(lista.filter((j) => minhas.includes(j.hwnd))).toEqual([])
})

test('a escolha de janela abre pela tela inicial e fecha com Esc', async () => {
  const { janela } = amb
  await janela.getByRole('button', { name: 'Uma janela' }).click()
  const dialogo = janela.getByRole('dialog', { name: 'Gravar uma janela' })
  await expect(dialogo).toBeVisible()
  await expect(dialogo.getByText(/Procurando|Nenhuma janela|Não consegui/).or(dialogo.getByRole('listbox'))).toBeVisible()
  await janela.keyboard.press('Escape')
  await expect(dialogo).toBeHidden()
})

test('janela fechada: avisa em vez de gravar a tela inteira', async () => {
  const erro = await amb.janela.evaluate(async () => {
    try { await window.api.iniciarGravacao(null, null, false, 0, false, null, null, { hwnd: '1', nome: 'Planilha' }); return null } catch (e) { return String(e) }
  })
  expect(erro).toContain('A janela "Planilha" foi fechada')
})

test('grava só a janela, do tamanho dela, com os ícones escondidos enquanto grava', async () => {
  const { app, janela } = amb
  // Janela de teste: 640 × 400 (DIP) em (120, 90) da tela principal.
  const alvo = await app.evaluate(async ({ BrowserWindow, screen }) => {
    const w = new BrowserWindow({ x: 120, y: 90, width: 640, height: 400, frame: false, show: false, backgroundColor: '#1d6fa8', title: 'Janela de teste' })
    await w.loadURL('data:text/html,<body style="margin:0;background:%231d6fa8"></body>')
    w.show()
    const b = w.getBounds()
    const fisico = screen.dipToScreenRect(null, b)
    return { hwnd: w.getNativeWindowHandle().readBigUInt64LE(0).toString(), largura: fisico.width, altura: fisico.height }
  })
  const marca = join(amb.pasta, 'dados', 'icones-escondidos')
  const base = join(amb.pasta, 'Documentos', 'Luneta', 'Gravações')
  const antes = new Set(readdirSync(base))
  const gravando = janela.evaluate(async (a) => {
    try {
      await window.api.iniciarGravacao(null, null, false, 0, false, null, null, { hwnd: a.hwnd, nome: 'Janela de teste' }, true)
      await new Promise((ok) => setTimeout(ok, 2500))
      await window.api.pararGravacao()
      return null
    } catch (e) {
      return String(e)
    }
  }, alvo)
  // Enquanto grava, a marca dos ícones escondidos existe (é ela que os traz de volta se a Luneta cair).
  await expect.poll(() => existsSync(marca), { timeout: 15000 }).toBe(true)
  const erro = await gravando
  test.skip(!!erro && /bloquead|desligad|Access|DXGI|ddagrab|desktop duplication/i.test(erro), `tela indisponível: ${erro}`)
  expect(erro).toBeNull()
  await expect.poll(() => existsSync(marca)).toBe(false)
  const nova = readdirSync(base).find((d) => !antes.has(d))!
  const info = inspecionar(join(base, nova, 'gravacao.mp4'))
  // Do tamanho da janela (com os lados pares que o vídeo exige).
  expect(Math.abs(info.largura - alvo.largura)).toBeLessThanOrEqual(2)
  expect(Math.abs(info.altura - alvo.altura)).toBeLessThanOrEqual(2)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.getTitle() === 'Janela de teste').forEach((w) => w.destroy()))
})
