// Janela "Gravação pronta" (copiar o link, copiar ou salvar o vídeo, editar) logo depois de parar.
// Ligada até a pessoa desligar, na própria janela ou na tela inicial.
const CHAVE = 'luneta:janelaPronta'

export function mostrarJanelaPronta(): boolean {
  try { return localStorage.getItem(CHAVE) !== 'nao' } catch { return true }
}

export function guardarJanelaPronta(sim: boolean): void {
  try { localStorage.setItem(CHAVE, sim ? 'sim' : 'nao') } catch { /* sem armazenamento */ }
}
