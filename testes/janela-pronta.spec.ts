// Janela "Gravação pronta": aparece por cima do editor logo depois de parar a gravação, com
// copiar o link, copiar o vídeo (arquivo na área de transferência), salvar o vídeo e editar.
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DURACAO, abrirLuneta, inspecionar, type Ambiente } from './preparar'

test.describe.configure({ mode: 'serial' })

let amb: Ambiente
test.beforeAll(async () => { amb = await abrirLuneta() })
test.afterAll(async () => { await amb?.fechar() })

/** O mesmo aviso que o processo principal manda quando a gravação termina. */
async function terminarGravacao(): Promise<void> {
  await amb.app.evaluate(({ BrowserWindow }, pasta) => {
    BrowserWindow.getAllWindows().find((w) => !w.isDestroyed())!.webContents.send('gravacao:concluida', pasta)
  }, amb.gravacao)
}

const janelaPronta = (): ReturnType<Ambiente['janela']['getByRole']> => amb.janela.getByRole('dialog', { name: 'Gravação pronta' })

test('aparece por cima do editor ao parar, e Esc vai direto ao editor', async () => {
  const { janela } = amb
  await expect(janela.locator('.cartao-video')).toHaveCount(1)
  await terminarGravacao()
  await expect(janelaPronta()).toBeVisible()
  await expect(janela.locator('canvas.previa')).toBeAttached() // o editor já carrega por trás
  await expect(janelaPronta().getByRole('button', { name: /Editar/ })).toBeFocused()
  await expect(janelaPronta()).toContainText('0:06')
  await expect(janelaPronta().getByRole('button', { name: /Salvar o vídeo/ })).toContainText('MP4 em 1080p')
  await expect(janelaPronta().locator('.pronta-gratis')).toContainText('Feito com Luneta')
  // A janela do Pro abre por cima; o primeiro Esc fecha só ela.
  await janelaPronta().getByRole('button', { name: 'Sem selo na Pro' }).click()
  const pro = janela.locator('.modal-licenca')
  await expect(pro).toBeVisible()
  await pro.getByRole('button', { name: 'Fechar' }).hover() // clicável = está por cima da janelinha
  await janela.keyboard.press('Escape')
  await expect(pro).toBeHidden()
  await expect(janelaPronta()).toBeVisible()
  // O Tab dá a volta dentro da janela, sem escapar para o editor por trás.
  for (let i = 0; i < 9; i++) {
    await janela.keyboard.press(i % 3 ? 'Tab' : 'Shift+Tab')
    expect(await janela.evaluate(() => !!document.activeElement?.closest('.janela-pronta'))).toBe(true)
  }
  // Esc fecha na hora e o editor fica pronto para usar.
  await janela.keyboard.press('Escape')
  await expect(janelaPronta()).toBeHidden()
  await expect(janela.locator('.bloco-zoom').first()).toBeVisible()
})

test('copiar o vídeo exporta em 1080p e põe o arquivo na área de transferência do Windows', async () => {
  await terminarGravacao()
  const caixa = janelaPronta()
  await expect(caixa.getByRole('button', { name: /Copiar o vídeo/ })).toBeEnabled()
  await caixa.getByRole('button', { name: /Copiar o vídeo/ }).click()
  await expect(caixa.locator('.pronta-feito')).toContainText('Vídeo copiado', { timeout: 180_000 })

  const mp4 = join(amb.gravacao, 'Luneta.mp4')
  const info = inspecionar(mp4)
  expect([info.largura, info.altura]).toEqual([1920, 1080])
  expect(info.temAudio).toBe(true)
  expect(Math.abs(info.duracao - DURACAO)).toBeLessThan(0.4)
  // O que o Explorador, o WhatsApp e o e-mail leem ao colar: a lista de arquivos (CF_HDROP).
  // Volta em base64 (UTF-8): o console do PowerShell estraga o "ç" de "Gravações".
  const base64 = execFileSync('powershell.exe', ['-NoProfile', '-Command',
    '[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((Get-Clipboard -Format FileDropList | Select-Object -First 1).FullName))'], { encoding: 'utf8' }).trim()
  expect(Buffer.from(base64, 'base64').toString('utf8').toLowerCase()).toBe(mp4.toLowerCase())
})

test('salvar o vídeo copia o mesmo MP4 para onde a pessoa escolher, sem exportar de novo', async () => {
  const caixa = janelaPronta()
  const mp4 = join(amb.gravacao, 'Luneta.mp4')
  const antes = statSync(mp4).mtimeMs
  const destino = join(amb.pasta, 'Minha aula.mp4')
  // A janela "Salvar como" do Windows não dá para clicar no teste: ela responde o destino direto.
  await amb.app.evaluate(({ dialog }, caminho) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: caminho })) as typeof dialog.showSaveDialog
  }, destino)
  await caixa.getByRole('button', { name: /Salvar o vídeo/ }).click()
  await expect(caixa.locator('.pronta-feito')).toContainText('Salvo como Minha aula.mp4')
  await expect(caixa.getByRole('button', { name: 'Mostrar na pasta' })).toBeVisible()
  expect(existsSync(destino)).toBe(true)
  expect(statSync(destino).size).toBe(statSync(mp4).size)
  expect(statSync(mp4).mtimeMs).toBe(antes)
})

test('copiar o link sem internet mostra o erro na própria janela', async () => {
  const caixa = janelaPronta()
  await caixa.getByRole('button', { name: /Copiar o link/ }).click()
  await expect(caixa.locator('.aviso-erro')).toBeVisible({ timeout: 30_000 })
  await expect(caixa.getByRole('button', { name: /Copiar o link/ })).toBeEnabled()
})

test('dá para desligar: a próxima gravação abre direto no editor, e a tela inicial religa', async () => {
  const { janela } = amb
  await janelaPronta().getByText('Mostrar ao parar de gravar').click()
  await expect(janelaPronta().getByRole('switch')).not.toBeChecked()
  await janela.keyboard.press('Escape')
  await expect(janelaPronta()).toBeHidden()
  await terminarGravacao()
  await expect(janela.locator('canvas.previa')).toBeVisible()
  await janela.waitForTimeout(800)
  await expect(janelaPronta()).toBeHidden()

  await janela.getByRole('button', { name: 'Gravações' }).click()
  const chave = janela.getByRole('switch', { name: /Gravação pronta ao parar/ })
  await expect(chave).not.toBeChecked()
  await chave.check({ force: true })
  await terminarGravacao()
  await expect(janelaPronta()).toBeVisible()
  await janela.keyboard.press('Escape')
})

test('nenhum erro no console', async () => {
  const erros = amb.errosConsole.filter((e) => !/127\.0\.0\.1:9|ERR_CONNECTION_REFUSED|Failed to fetch/.test(e))
  expect(erros).toEqual([])
})
