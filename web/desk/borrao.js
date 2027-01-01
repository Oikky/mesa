// O fundo como tinta que alguém passou a mão por cima: pega um desenho pronto (o céu do ceu.js) e arrasta as cores em
// pinceladas tortas em volta do disco. Um desenho por vez, na placa; parado não gasta nada.
const V = "attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }";
const F = `precision highp float;
uniform sampler2D t; uniform vec2 tam, c; uniform float forca;
float s(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ru(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(s(i), s(i + vec2(1, 0)), f.x), mix(s(i + vec2(0, 1)), s(i + vec2(1, 1)), f.x), f.y); }
float nuvem(vec2 p) { return ru(p) * .55 + ru(p * 2.1 + 7.) * .28 + ru(p * 4.3 + 19.) * .17; }
vec3 cor(vec2 p) { return texture2D(t, clamp(p / tam, .002, .998)).rgb; }
// pra onde a mão foi neste ponto: em volta do disco, mas torta
vec2 mao(vec2 p) { vec2 d = p - c; float a = atan(d.y, d.x) + 1.571 + (nuvem(p / tam.y * 2.3 + 3.) - .5) * 3.6; return vec2(cos(a), sin(a)); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, tam.y - gl_FragCoord.y);
  float h = tam.y;
  float passo = h * (.005 + .016 * nuvem(p / h * 1.4 + 31.));  // uns lugares ela apertou mais que outros
  passo *= .5 * forca;
  vec3 soma = cor(p); float peso = 1., cerda = 0., riscos = 0., sorteio = s(p + .5);
  for (int lado = 0; lado < 2; lado++) {
    float sinal = lado == 0 ? 1. : -.6;
    vec2 q = p + mao(p) * passo * sinal * (sorteio - 1.);  // cada ponto começa num lugar do passo: senão as amostras viram bolinhas
    for (int i = 1; i < 44; i++) {
      q += mao(q) * passo * sinal;
      float w = 1. - float(i) / 52.;
      // a cor não sai de onde a mão passou, mas um pouco do lado: a beirada fica rasgada
      vec2 torto = vec2(nuvem(q / h * 2.6 + 11.), nuvem(q / h * 2.6 + 47.)) - .5;
      vec3 k = cor(q + torto * h * .2 * forca * forca);
      float forte = w * (1. + 7. * smoothstep(.45, .95, dot(k, vec3(.3, .6, .1))));  // luz arrasta mais: a estrela vira risco, não some
      soma += k * forte;
      cerda += ru(q / h * 150.) * w;  // o mesmo caminho por cima de um chuvisco vira os riscos das cerdas
      riscos += w;
      peso += forte;
    }
  }
  vec3 r = soma / peso;
  r *= 1. + (cerda / riscos - .5) * .6;
  r += (s(p) - .5) / 160.;
  gl_FragColor = vec4(r, 1.);
}`;

/** `borrao(canvas)` devolve desenha(fonte, cx, cy, quanto): borra a `fonte` (outro canvas) no `canvas`, em volta de (cx, cy) em px dele; `quanto` 1 desmancha
 *  tudo, menos deixa ver o desenho.
 *  Sem WebGL devolve null: fica o desenho liso. `lenta`: não há placa de vídeo, é o processador quem pinta, quase 2 s por vez em metade da tela. */
export function borrao(canvas) {
  const g = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!g) return null;
  const prog = g.createProgram();
  for (const [tipo, texto] of [[g.VERTEX_SHADER, V], [g.FRAGMENT_SHADER, F]]) {
    const sh = g.createShader(tipo);
    g.shaderSource(sh, texto);
    g.compileShader(sh);
    if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) { console.warn(g.getShaderInfoLog(sh)); return null; }
    g.attachShader(prog, sh);
  }
  g.bindAttribLocation(prog, 0, "p");
  g.linkProgram(prog);
  g.useProgram(prog);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  g.bindTexture(g.TEXTURE_2D, g.createTexture());
  for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, v);
  const forca = g.getUniformLocation(prog, "forca"), tam = g.getUniformLocation(prog, "tam"), c = g.getUniformLocation(prog, "c");
  const nome = g.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL, lenta = /SwiftShader|Basic Render/.test(nome && g.getParameter(nome));
  return Object.assign((fonte, cx, cy, quanto = 1) => {
    g.uniform1f(forca, quanto);
    g.viewport(0, 0, canvas.width, canvas.height);
    g.uniform2f(tam, canvas.width, canvas.height);
    g.uniform2f(c, cx, cy);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, fonte);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }, { lenta });
}
