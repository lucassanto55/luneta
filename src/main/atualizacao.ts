import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import { gravando } from './gravador'
import { SERVIDOR_LINKS } from './servidor'

// Atualização automática: o app confere lunetaapp.com/download/latest.yml ao abrir e a cada
// hora, baixa a versão nova em segundo plano e avisa a interface. Quem não clicar em
// "Atualizar" recebe a versão nova ao fechar o app. O arquivo baixado é conferido pelo SHA-512
// que vem no latest.yml (servido pelo nosso domínio, por HTTPS).

let pronta: string | null = null
let avisar: (versao: string) => void = () => {}

export const versaoPronta = (): string | null => pronta

export function iniciarAtualizacoes(aoFicarPronta: (versao: string) => void): void {
  avisar = aoFicarPronta
  if (!app.isPackaged) return
  autoUpdater.setFeedURL({ provider: 'generic', url: `${SERVIDOR_LINKS}/download` })
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.logger = null
  autoUpdater.on('update-downloaded', (info) => {
    pronta = info.version
    avisar(info.version)
  })
  // Sem internet ou servidor fora do ar: tenta de novo na próxima vez, sem incomodar ninguém.
  autoUpdater.on('error', () => {})
  const conferir = (): void => void autoUpdater.checkForUpdates().catch(() => {})
  setTimeout(conferir, 15_000)
  setInterval(conferir, 3600 * 1000)
}

/** Fecha e instala a versão nova (nunca no meio de uma gravação). */
export function instalarAgora(): boolean {
  if (!pronta || gravando()) return false
  // isSilent: sem as telas do instalador; isForceRunAfter: abre a Luneta de novo no fim.
  setImmediate(() => autoUpdater.quitAndInstall(true, true))
  return true
}
