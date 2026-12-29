/**
 * Músicas de fundo que vêm com a Luneta (app/resources/musicas, CC0 do HoliznaCC0; ver LICENCAS.md lá).
 * Lista por categoria, prévia antes de escolher e volume só da música.
 */
export interface MusicaLuneta {
  id: string
  nome: string
  categoria: 'Lo-fi' | 'Piano e jazz'
  arquivo: string
}

export const MUSICAS_LUNETA: MusicaLuneta[] = [
  { id: 'calm-currents', nome: 'Calm Currents', categoria: 'Lo-fi', arquivo: 'calm-currents.mp3' },
  { id: 'tokyo-sunset', nome: 'Tokyo Sunset', categoria: 'Lo-fi', arquivo: 'tokyo-sunset.mp3' },
  { id: 'tranquil-mindscape', nome: 'Tranquil Mindscape', categoria: 'Lo-fi', arquivo: 'tranquil-mindscape.mp3' },
  { id: 'walking-away', nome: 'Walking Away', categoria: 'Lo-fi', arquivo: 'walking-away.mp3' },
  { id: 'morning-coffee', nome: 'Morning Coffee', categoria: 'Lo-fi', arquivo: 'morning-coffee.mp3' },
  { id: 'drifting-piano', nome: 'Drifting Piano', categoria: 'Piano e jazz', arquivo: 'drifting-piano.mp3' },
  { id: 'spring-on-the-horizon', nome: 'Spring On The Horizon', categoria: 'Piano e jazz', arquivo: 'spring-on-the-horizon.mp3' },
  { id: 'busted-jazz', nome: 'Busted Jazz', categoria: 'Piano e jazz', arquivo: 'busted-jazz.mp3' }
]

/** Volume inicial da música: 5% (faixas niveladas em cerca de -14,5 LUFS). */
export const VOLUME_MUSICA_PADRAO = 0.05
