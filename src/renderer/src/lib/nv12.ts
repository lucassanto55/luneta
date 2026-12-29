// Converte o quadro final (RGB) para NV12 na própria placa de vídeo, antes de ler os pixels.
// NV12 é o formato que os encoders de vídeo usam: 1,5 byte por pixel em vez de 4. Ler da GPU e
// mandar para o ffmpeg fica 2,7× mais leve (medido: 22 ms → 6 ms para ler um quadro 1080p).
//
// Layout NV12: plano Y (largura × altura bytes) e depois U e V intercalados com metade da
// resolução (largura × altura/2 bytes). Cada pixel RGBA da saída carrega 4 bytes desse arquivo.

const VERTICES = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`

// Cores em BT.709, faixa limitada (16–235), o padrão de vídeo HD.
const FRAGMENTOS = `#version 300 es
precision highp float;
uniform sampler2D tela;
uniform int altura;
out vec4 cor;
float Y(vec3 c) { return (16.0 + 219.0 * dot(c, vec3(0.2126, 0.7152, 0.0722))) / 255.0; }
vec2 UV(vec3 c) {
  return vec2(128.0 + 224.0 * dot(c, vec3(-0.1146, -0.3854, 0.5)), 128.0 + 224.0 * dot(c, vec3(0.5, -0.4542, -0.0458))) / 255.0;
}
vec3 px(int x, int y) { return texelFetch(tela, ivec2(x, y), 0).rgb; }
void main() {
  ivec2 o = ivec2(gl_FragCoord.xy); // linha 0 do framebuffer = 1ª linha lida pelo readPixels
  int x = o.x * 4;
  if (o.y < altura) {
    cor = vec4(Y(px(x, o.y)), Y(px(x + 1, o.y)), Y(px(x + 2, o.y)), Y(px(x + 3, o.y)));
  } else {
    int y = (o.y - altura) * 2; // cada amostra de cor vale para um bloco 2×2
    vec3 a = (px(x, y) + px(x + 1, y) + px(x, y + 1) + px(x + 1, y + 1)) * 0.25;
    vec3 b = (px(x + 2, y) + px(x + 3, y) + px(x + 2, y + 1) + px(x + 3, y + 1)) * 0.25;
    cor = vec4(UV(a), UV(b));
  }
}`

/** Quantos quadros podem estar sendo lidos da GPU ao mesmo tempo (quem chama respeita isso). */
export const LEITURAS_SIMULTANEAS = 3

export class ConversorNv12 {
  private gl: WebGL2RenderingContext
  readonly bytes: number
  private pbos: WebGLBuffer[] = []
  private proximoPbo = 0

  /** Largura múltipla de 4 e altura par (garantido pelo editor). */
  private constructor(private largura: number, private altura: number, gl: WebGL2RenderingContext) {
    this.gl = gl
    this.bytes = (largura * altura * 3) / 2
    for (let i = 0; i < LEITURAS_SIMULTANEAS; i++) {
      const b = gl.createBuffer()!
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b)
      gl.bufferData(gl.PIXEL_PACK_BUFFER, this.bytes, gl.STREAM_READ)
      this.pbos.push(b)
    }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
  }

  static criar(largura: number, altura: number): ConversorNv12 | null {
    if (largura % 4 || altura % 2) return null
    const gl = new OffscreenCanvas(largura / 4, (altura * 3) / 2).getContext('webgl2', {
      antialias: false, depth: false, stencil: false, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true
    })
    if (!gl) return null
    const compilar = (tipo: number, fonte: string): WebGLShader => {
      const s = gl.createShader(tipo)!
      gl.shaderSource(s, fonte)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      return s
    }
    const programa = gl.createProgram()!
    gl.attachShader(programa, compilar(gl.VERTEX_SHADER, VERTICES))
    gl.attachShader(programa, compilar(gl.FRAGMENT_SHADER, FRAGMENTOS))
    gl.linkProgram(programa)
    if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) return null
    gl.useProgram(programa)
    // Um triângulo que cobre a tela toda.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const p = gl.getAttribLocation(programa, 'p')
    gl.enableVertexAttribArray(p)
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.uniform1i(gl.getUniformLocation(programa, 'altura'), altura)
    gl.viewport(0, 0, largura / 4, (altura * 3) / 2)
    return new ConversorNv12(largura, altura, gl)
  }

  /**
   * Converte o quadro e devolve os bytes NV12 quando a placa de vídeo terminar. A leitura é
   * assíncrona (buffer de leitura + fence): enquanto a GPU desenha e converte este quadro, a
   * CPU já cuida do anterior. Ler na hora (readPixels direto) fazia tudo esperar a GPU a cada
   * quadro (~18 ms em 1080p na máquina de teste). Até LEITURAS_SIMULTANEAS ao mesmo tempo.
   */
  converter(fonte: OffscreenCanvas): Promise<ArrayBuffer> {
    const gl = this.gl
    const pbo = this.pbos[this.proximoPbo]
    this.proximoPbo = (this.proximoPbo + 1) % this.pbos.length
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fonte)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo)
    gl.readPixels(0, 0, this.largura / 4, (this.altura * 3) / 2, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!
    gl.flush()
    return new Promise((ok, erro) => {
      const conferir = (): void => {
        const estado = gl.clientWaitSync(sync, 0, 0)
        if (estado === gl.TIMEOUT_EXPIRED) { setTimeout(conferir, 1); return }
        gl.deleteSync(sync)
        if (estado === gl.WAIT_FAILED) { erro(new Error('A placa de vídeo não terminou a conversão.')); return }
        const saida = new Uint8Array(this.bytes)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo)
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, saida)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
        ok(saida.buffer)
      }
      conferir()
    })
  }
}
