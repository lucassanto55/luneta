// Janelas de outros programas e ícones da área de trabalho. O Electron lista as janelas, mas não
// sabe onde elas estão nem consegue trazê-las para a frente; para isso um PowerShell fica aberto
// em segundo plano com algumas funções do Windows (user32 e dwmapi), respondendo uma linha por pedido.
import { app, BrowserWindow, desktopCapturer, screen } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { existsSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { AreaGravacao } from './gravador'

/** Uma janela aberta que pode ser gravada (o que a tela de escolha mostra). */
export interface JanelaAberta {
  /** Número da janela no Windows (HWND), em texto. */
  hwnd: string
  nome: string
  /** Null quando está minimizada (o Windows não desenha janela minimizada). */
  miniatura: string | null
  icone: string | null
  minimizada: boolean
}

const CODIGO = `
using System; using System.Runtime.InteropServices; using System.Text;
public static class LunetaJanelas {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  delegate bool CadaJanela(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(CadaJanela f, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmNumero(IntPtr h, int a, out int v, int s);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool herdar, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int f, StringBuilder s, ref int n);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  static string B64(string s) { return Convert.ToBase64String(Encoding.UTF8.GetBytes(s)); }
  // Janelas de programa (como as da barra de tarefas), da mais recente para a mais antiga, também as
  // minimizadas: "hwnd minimizada pid exe título;..." (exe e título em base64), ou "nada".
  public static string Listar() {
    StringBuilder sb = new StringBuilder();
    EnumWindows(delegate (IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
      int ex = GetWindowLong(h, -20);
      if ((ex & 0x80) != 0 || (ex & 0x08000000) != 0) return true;
      int oculta;
      if (DwmNumero(h, 14, out oculta, 4) == 0 && oculta != 0) return true;
      StringBuilder t = new StringBuilder(512);
      if (GetWindowText(h, t, 512) == 0) return true;
      StringBuilder c = new StringBuilder(256);
      GetClassName(h, c, 256);
      string classe = c.ToString();
      if (classe == "Progman" || classe == "WorkerW" || classe == "Shell_TrayWnd") return true;
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      string exe = "";
      IntPtr p = OpenProcess(0x1000, false, pid);
      if (p != IntPtr.Zero) {
        StringBuilder e = new StringBuilder(1024); int n = 1024;
        if (QueryFullProcessImageName(p, 0, e, ref n)) exe = e.ToString();
        CloseHandle(p);
      }
      sb.Append(h.ToInt64()).Append(' ').Append(IsIconic(h) ? 1 : 0).Append(' ').Append(pid).Append(' ').Append(B64(exe)).Append(' ').Append(B64(t.ToString())).Append(';');
      return true;
    }, IntPtr.Zero);
    return sb.Length == 0 ? "nada" : sb.ToString();
  }
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out R r, int s);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string n);
  public static void Iniciar() { SetProcessDpiAwarenessContext(new IntPtr(-4)); }
  // Retângulo visível (sem a sombra), em pixels físicos: "x y largura altura", ou "nada".
  public static string Retangulo(long n) {
    IntPtr h = new IntPtr(n);
    if (!IsWindow(h) || IsIconic(h)) return "nada";
    R r;
    if (DwmGetWindowAttribute(h, 9, out r, 16) != 0 && !GetWindowRect(h, out r)) return "nada";
    return r.L + " " + r.T + " " + (r.Ri - r.L) + " " + (r.B - r.T);
  }
  // Traz para a frente (e desminimiza). O Alt solto antes libera a troca de janela em primeiro plano.
  public static string Frente(long n) {
    IntPtr h = new IntPtr(n);
    if (!IsWindow(h)) return "nada";
    if (IsIconic(h)) ShowWindow(h, 9);
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    BringWindowToTop(h);
    return SetForegroundWindow(h) ? "ok" : "talvez";
  }
  static IntPtr ListaDeIcones() {
    IntPtr d = FindWindowEx(FindWindow("Progman", null), IntPtr.Zero, "SHELLDLL_DefView", null);
    IntPtr w = IntPtr.Zero;
    while (d == IntPtr.Zero && (w = FindWindowEx(IntPtr.Zero, w, "WorkerW", null)) != IntPtr.Zero)
      d = FindWindowEx(w, IntPtr.Zero, "SHELLDLL_DefView", null);
    return d == IntPtr.Zero ? IntPtr.Zero : FindWindowEx(d, IntPtr.Zero, "SysListView32", null);
  }
  // Só esconde a camada dos ícones (não muda a configuração do Windows): se algo der errado,
  // reabrir o Explorer ou a Luneta traz de volta.
  public static string Icones(bool mostrar) {
    IntPtr l = ListaDeIcones();
    if (l == IntPtr.Zero) return "nada";
    ShowWindow(l, mostrar ? 5 : 0);
    return IsWindowVisible(l) == mostrar ? "ok" : "talvez";
  }
}`

const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${CODIGO}
'@
[LunetaJanelas]::Iniciar()
[Console]::Out.WriteLine('pronto'); [Console]::Out.Flush()
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $p = $l.Split(' ')
  try {
    switch ($p[0]) {
      'ret' { $r = [LunetaJanelas]::Retangulo([long]$p[1]) }
      'frente' { $r = [LunetaJanelas]::Frente([long]$p[1]) }
      'icones' { $r = [LunetaJanelas]::Icones($p[1] -eq '1') }
      'listar' { $r = [LunetaJanelas]::Listar() }
      default { $r = 'nada' }
    }
  } catch { $r = 'nada' }
  [Console]::Out.WriteLine($r); [Console]::Out.Flush()
}`

let processo: ChildProcessWithoutNullStreams | null = null
let pronto: Promise<void> | null = null
let saida = ''
const esperando: ((linha: string) => void)[] = []
let fila: Promise<unknown> = Promise.resolve()

function abrir(): Promise<void> {
  if (pronto && processo && processo.exitCode === null) return pronto
  saida = ''
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], { windowsHide: true })
  processo = p
  pronto = new Promise<void>((resolve, reject) => {
    const limite = setTimeout(() => reject(new Error('O Windows demorou para responder.')), 20000)
    p.stdout.setEncoding('utf8')
    p.stdout.on('data', (d: string) => {
      saida += d
      let i: number
      while ((i = saida.indexOf('\n')) >= 0) {
        const linha = saida.slice(0, i).trim()
        saida = saida.slice(i + 1)
        if (linha === 'pronto') { clearTimeout(limite); resolve() } else esperando.shift()?.(linha)
      }
    })
    p.on('exit', () => {
      clearTimeout(limite)
      reject(new Error('O ajudante do Windows fechou.'))
      while (esperando.length) esperando.shift()?.('nada')
      if (processo === p) { processo = null; pronto = null }
    })
  })
  pronto.catch(() => {})
  return pronto
}

/** Manda um pedido ao ajudante e espera a resposta (um de cada vez). */
function pedir(comando: string): Promise<string> {
  const vez = fila.then(async () => {
    await abrir()
    return new Promise<string>((resolve) => {
      esperando.push(resolve)
      processo!.stdin.write(comando + '\n')
    })
  })
  fila = vez.catch(() => {})
  return vez
}

/** Abre o ajudante antes de precisar (o PowerShell leva 1 a 2 s para começar). */
export function prepararAjudante(): void {
  void abrir().catch(() => {})
}

/**
 * Miniatura toda preta: camadas invisíveis de outros programas (sobreposição da NVIDIA, avisos da
 * placa de som, janelinhas de status), que não são o que alguém quer gravar.
 */
function apagada(bgra: Buffer): boolean {
  let acesos = 0
  for (let i = 0; i < bgra.length; i += 16) if (bgra[i] + bgra[i + 1] + bgra[i + 2] > 24) acesos++
  return acesos < bgra.length / 16 / 200
}

/** Janelas abertas que dá para gravar (sem as da própria Luneta), com miniatura e ícone. */
export async function listarJanelas(): Promise<JanelaAberta[]> {
  prepararAjudante()
  const minhas = new Set(BrowserWindow.getAllWindows().map((w) => w.getMediaSourceId()))
  // O Electron só mostra as janelas que não estão minimizadas (o usuário tinha o Explorador e o
  // ChatGPT minimizados e a lista vinha vazia, 24/10). A lista vem do próprio Windows; o Electron
  // só dá as miniaturas das que estão à vista.
  const [doWindows, fontes] = await Promise.all([
    pedir('listar').catch(() => 'nada'),
    desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 400, height: 250 }, fetchWindowIcons: true })
  ])
  const porHwnd = new Map(fontes.filter((f) => !minhas.has(f.id)).map((f) => [f.id.split(':')[1] ?? '', f]))
  const miniatura = (f: Electron.DesktopCapturerSource | undefined): string | null =>
    f && !f.thumbnail.isEmpty() && !apagada(f.thumbnail.toBitmap()) ? 'data:image/jpeg;base64,' + f.thumbnail.toJPEG(75).toString('base64') : null
  const icone = (f: Electron.DesktopCapturerSource | undefined): string | null =>
    f?.appIcon && !f.appIcon.isEmpty() ? f.appIcon.resize({ width: 32 }).toDataURL() : null

  if (doWindows === 'nada') {
    // Sem o ajudante: só as que o Electron vê.
    return [...porHwnd.entries()]
      .filter(([hwnd, f]) => /^\d+$/.test(hwnd) && f.name.trim() && miniatura(f))
      .map(([hwnd, f]) => ({ hwnd, nome: f.name, miniatura: miniatura(f), icone: icone(f), minimizada: false }))
  }
  const texto = (b64: string): string => Buffer.from(b64, 'base64').toString('utf8')
  const lista: JanelaAberta[] = []
  for (const item of doWindows.split(';')) {
    const [hwnd, min, pid, exe64, nome64] = item.split(' ')
    if (!/^\d+$/.test(hwnd ?? '') || Number(pid) === process.pid || !nome64) continue
    const f = porHwnd.get(hwnd)
    const minimizada = min === '1'
    const mini = minimizada ? null : miniatura(f)
    // À vista e sem imagem nenhuma: camada invisível de outro programa (sobreposição da NVIDIA...).
    if (!minimizada && !mini) continue
    let ic = icone(f)
    const exe = texto(exe64 ?? '')
    if (!ic && exe) ic = await app.getFileIcon(exe, { size: 'normal' }).then((i) => (i.isEmpty() ? null : i.toDataURL())).catch(() => null)
    lista.push({ hwnd, nome: texto(nome64), miniatura: mini, icone: ic, minimizada })
  }
  return lista
}

/** Traz a janela para a frente. Falso se ela não existe mais. */
export async function trazerJanela(hwnd: string): Promise<boolean> {
  if (!/^\d+$/.test(hwnd)) return false
  return (await pedir(`frente ${hwnd}`)) !== 'nada'
}

/**
 * Onde a janela está agora, como uma área da tela onde ela aparece (a parte dela que está fora da
 * tela fica de fora). Null se a janela foi fechada ou está minimizada.
 */
export async function areaDaJanela(hwnd: string): Promise<AreaGravacao | null> {
  if (!/^\d+$/.test(hwnd)) return null
  const r = (await pedir(`ret ${hwnd}`)).split(' ').map(Number)
  if (r.length !== 4 || r.some((n) => !Number.isFinite(n)) || r[2] < 32 || r[3] < 32) return null
  const dip = screen.screenToDipRect(null, { x: r[0], y: r[1], width: r[2], height: r[3] })
  const tela = screen.getDisplayMatching(dip)
  const b = tela.bounds
  const x0 = Math.max(dip.x, b.x), y0 = Math.max(dip.y, b.y)
  const x1 = Math.min(dip.x + dip.width, b.x + b.width), y1 = Math.min(dip.y + dip.height, b.y + b.height)
  if (x1 - x0 < 32 || y1 - y0 < 32) return null
  return { telaId: tela.id, x: x0 - b.x, y: y0 - b.y, largura: x1 - x0, altura: y1 - y0 }
}

// Marca em disco enquanto os ícones estão escondidos: se a Luneta cair, ela os mostra ao reabrir.
const marcaIcones = (): string => join(app.getPath('userData'), 'icones-escondidos')

/** Esconde os ícones da área de trabalho (até chamar mostrarIcones). */
export async function esconderIcones(): Promise<void> {
  writeFileSync(marcaIcones(), new Date().toISOString())
  await pedir('icones 0')
}

/** Mostra de novo os ícones, se a Luneta os escondeu (também depois de uma queda). */
export async function mostrarIcones(): Promise<void> {
  if (!existsSync(marcaIcones())) return
  await pedir('icones 1')
  rmSync(marcaIcones(), { force: true })
}

/** Ao fechar a Luneta: o pedido vai antes de o ajudante fechar (ele lê até o fim da entrada). */
export function encerrarAjudante(): void {
  if (!processo || processo.exitCode !== null) return
  if (existsSync(marcaIcones())) {
    processo.stdin.write('icones 1\n')
    rmSync(marcaIcones(), { force: true })
  }
  processo.stdin.end()
}
