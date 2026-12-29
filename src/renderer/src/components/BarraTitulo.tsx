// Barra do topo, integrada à janela (arrastável). À direita ficam os botões do Windows,
// desenhados pelo sistema, por isso a margem direita reservada no CSS.

interface Props {
  esquerda?: React.ReactNode
  centro?: React.ReactNode
  direita?: React.ReactNode
  /** No editor a barra vira um painel de vidro flutuante. */
  flutuante?: boolean
}

export default function BarraTitulo({ esquerda, centro, direita, flutuante }: Props): React.JSX.Element {
  return (
    <header className={'barra-titulo' + (flutuante ? ' flutuante' : '')}>
      <div className="barra-lado">
        <span className="marca">
          <Logo tamanho={22} />
          <span className="marca-nome">LUNETA</span>
        </span>
        {esquerda}
      </div>
      <div className="barra-centro">{centro}</div>
      <div className="barra-lado direita">{direita}</div>
    </header>
  )
}

/** Símbolo da Luneta: a lente, a lua crescente e o "clique". */
export function Logo({ tamanho = 22 }: { tamanho?: number }): React.JSX.Element {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 100 100" aria-hidden>
      <defs>
        <linearGradient id="luneta-lente" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8be8ff" />
          <stop offset="1" stopColor="#b9a7ff" />
        </linearGradient>
        <linearGradient id="luneta-lua" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#ecfbff" />
          <stop offset="0.55" stopColor="#9fe6ff" />
          <stop offset="1" stopColor="#a99bff" />
        </linearGradient>
        <mask id="luneta-crescente">
          <rect width="100" height="100" fill="#fff" />
          <circle cx="58" cy="44" r="18" fill="#000" />
        </mask>
      </defs>
      <circle cx="50" cy="50" r="40" fill="none" stroke="url(#luneta-lente)" strokeWidth="7" />
      <circle cx="47" cy="52" r="21" fill="url(#luneta-lua)" mask="url(#luneta-crescente)" />
      <circle cx="64" cy="46" r="4" fill="#fff" />
      <circle cx="64" cy="46" r="9" fill="none" stroke="#fff" strokeWidth="2" opacity="0.55" />
    </svg>
  )
}
