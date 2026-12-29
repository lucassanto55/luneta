// Oferta do momento (ex.: Black Friday), lida do servidor para o aviso da tela inicial no grátis.
// O texto vem de fora: só aceita textos curtos e link para lunetaapp.com; qualquer falha = sem aviso.
import type { Oferta } from '../shared/tipos'
import { SERVIDOR_LINKS } from './servidor'

const texto = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null)

export async function lerOferta(): Promise<Oferta | null> {
  try {
    const r = await fetch(`${SERVIDOR_LINKS}/api/oferta`, { signal: AbortSignal.timeout(8000) })
    if (!r.ok) return null
    const o = ((await r.json()) as { oferta?: Record<string, unknown> | null }).oferta
    if (!o) return null
    const id = texto(o['id'], 60), titulo = texto(o['titulo'], 90), detalhe = texto(o['detalhe'], 200), url = texto(o['url'], 300)
    if (!id || !titulo || !detalhe || !url || !url.startsWith('https://lunetaapp.com/')) return null
    return { id, titulo, detalhe, url }
  } catch {
    return null
  }
}
