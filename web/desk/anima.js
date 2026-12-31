// Desenha as animações das janelas (fundo/anima.cjs manda as fotos e diz o que fazer). Um retângulo de malha na placa: a
// gota escorre entortando a malha; a borrada mistura a foto no próprio desenho.
const V = `attribute vec2 q; uniform vec4 de; uniform vec2 tela, alvo; uniform float t, k, folga; uniform int modo; varying vec2 v;
float liso(float x) { x = clamp(x, 0., 1.); return x * x * (3. - 2. * x); }
void main() {
  v = q * (1. + 2. * folga) - folga;
  vec2 p = de.xy + v * de.zw;
  if (modo == 1) {
    float afunila = liso(t / .45), desce = liso((t - .12) / .88);
    p.y = mix(de.y + v.y * de.w, alvo.y, clamp(desce * (1. + .55 * v.y), 0., 1.));
    float g = liso((p.y - de.y) / (alvo.y - de.y)) * afunila;
    p.x = mix(mix(de.x, alvo.x - 14. * k, g), mix(de.x + de.z, alvo.x + 14. * k, g), v.x);
  }
  gl_Position = vec4(p.x / tela.x * 2. - 1., 1. - p.y / tela.y * 2., 0., 1.);
}`;
const F = `precision highp float; precision highp int; varying vec2 v; uniform sampler2D foto; uniform vec4 corte, de; uniform float t, k, forca; uniform int modo;
float s(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ru(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(s(i), s(i + vec2(1, 0)), f.x), mix(s(i + vec2(0, 1)), s(i + vec2(1, 1)), f.x), f.y); }
vec4 pega(vec2 u) {
  // canto redondo como o do Windows, e nada fora da janela
  vec2 m = de.zw * .5, d = abs((u - .5) * de.zw) - m + 8. * k;
  float a = 1. - smoothstep(-.7, .7, length(max(d, 0.)) + min(max(d.x, d.y), 0.) - 8. * k);
  return vec4(texture2D(foto, corte.xy + clamp(u, 0., 1.) * corte.zw).bgr, 1.) * a;
}
void main() {
  if (modo != 2) { gl_FragColor = pega(v) * forca; return; }
  float f = t * t * .4 + t * .6; vec4 soma = vec4(0.); float peso = 0.;
  // a mão passou de lado: cada pedaço foi pra um canto, e arrastou
  vec2 torto = (vec2(ru(v * vec2(4., 9.) + 3.), ru(v * vec2(4., 9.) + 41.)) - .5) * f * .42 + vec2(-.05, .03) * f;
  vec2 mao = normalize(vec2(1., (ru(v * 3. + 9.) - .5) * 1.6)) * f * .2;
  float sorteio = s(gl_FragCoord.xy);
  for (int i = 0; i < 18; i++) { float g = (float(i) + sorteio) / 18. - .5, w = 1. - abs(g); soma += pega(v + torto + mao * g) * w; peso += w; }
  float x = clamp((t - .25) / .75, 0., 1.);
  gl_FragColor = soma / peso * (1. - x * x * (3. - 2. * x));
}`;

const tela = document.querySelector("canvas"), g = tela.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: "low-power" });
const prog = g.createProgram();
for (const [tipo, texto] of [[g.VERTEX_SHADER, V], [g.FRAGMENT_SHADER, F]]) {
  const sh = g.createShader(tipo);
  g.shaderSource(sh, texto);
  g.compileShader(sh);
  if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) console.error(g.getShaderInfoLog(sh));
  g.attachShader(prog, sh);
}
g.linkProgram(prog);
const serve = g.getProgramParameter(prog, g.LINK_STATUS);
if (!serve) console.error(g.getProgramInfoLog(prog));
g.useProgram(prog);
const LINHAS = 90, malha = [];
for (let i = 0; i < LINHAS; i++) for (const [x, y] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) malha.push(x, (i + y) / LINHAS);
g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
g.bufferData(g.ARRAY_BUFFER, new Float32Array(malha), g.STATIC_DRAW);
g.enableVertexAttribArray(g.getAttribLocation(prog, "q"));
g.vertexAttribPointer(g.getAttribLocation(prog, "q"), 2, g.FLOAT, false, 0, 0);
g.enable(g.BLEND);
g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
const fina = g.getExtension("EXT_texture_filter_anisotropic");
function textura(d) {
  const x = g.createTexture();
  g.bindTexture(g.TEXTURE_2D, x);
  for (const [a, b] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, a, b);
  // encolhida, a foto sai de cópias menores dela (e de várias amostras, porque ela espreme mais pros lados): sem isto o texto fervilha
  if (fina) g.texParameterf(g.TEXTURE_2D, fina.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, d.w, d.a, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(d.px.buffer, d.px.byteOffset, d.px.byteLength));
  g.generateMipmap(g.TEXTURE_2D);
  return x;
}
const onde = Object.fromEntries(["de", "tela", "alvo", "t", "k", "folga", "modo", "corte", "forca"].map((n) => [n, g.getUniformLocation(prog, n)]));

let k = 1, escala = 0, canto = [0, 0], quadro = 0, antes = 0;  // canto: onde a folha começa, em px da tela toda
const calmo = matchMedia("(prefers-reduced-motion: reduce)");
// Um voo é uma janela (ou várias juntas, no Win+D) indo e voltando da barra. Quem manda é o alvo dele (`pra`): mudou no
// meio, ele freia e volta de onde está, sem recomeçar. Cada um tem o seu, então vários andam ao mesmo tempo.
const voos = new Map();  // id -> { itens, p: 0 janela a 1 barra, vel, forca, modo, t, meta }
const ESCALONA = 140;  // ms entre a primeira e a última janela de um grupo

function pinta(it, n, i, v) {
  // no grupo cada uma sai um pouco depois da outra; numa só, é o próprio p
  const total = v.ms + (n > 1 ? ESCALONA : 0), t = v.modo === 2 ? v.t : Math.max(0, Math.min(1, (v.p * total - (n > 1 ? ESCALONA * i / (n - 1) : 0)) / v.ms));
  g.bindTexture(g.TEXTURE_2D, it.tex);
  g.uniform4f(onde.corte, ...it.corte);
  // `daqui`: em linha reta, de um lugar da tela até o dela (a escolhida no Alt+Tab)
  const reto = v.modo === 1 && it.daqui, q = reto ? t ** 4 : 0, de = (c) => it.de[c] + (reto ? (it.daqui[c] - it.de[c]) * q : 0);
  g.uniform4f(onde.de, de("x") - canto[0], de("y") - canto[1], de("w"), de("h"));
  g.uniform2f(onde.tela, tela.width, tela.height);
  g.uniform2f(onde.alvo, it.alvo[0] - canto[0], it.alvo[1] - canto[1]);
  g.uniform1f(onde.t, t);
  g.uniform1f(onde.k, k);
  g.uniform1f(onde.folga, v.modo === 2 ? .25 : .002);
  g.uniform1i(onde.modo, reto ? 0 : v.modo);
  g.uniform1f(onde.forca, v.forca);
  g.drawArrays(g.TRIANGLES, 0, LINHAS * 6);
}
function desenha() {
  g.clearColor(0, 0, 0, 0);
  g.clear(g.COLOR_BUFFER_BIT);
  for (const v of voos.values()) if (!v.escondido) v.itens.forEach((it, i) => it && pinta(it, v.n, i, v));
}
/** Um passo do voo; true quando chegou. */
function anda(v, dt) {
  const { meta } = v;
  if (meta.faz === "borra") return (v.t = Math.min(1, v.t + dt / meta.ms)) === 1;
  if (meta.faz === "some") return (v.forca = Math.max(0, v.forca - dt / meta.ms)) === 0;
  const quer = (meta.pra ? 1 : -1) / (meta.ms + (v.n > 1 ? ESCALONA : 0));
  v.vel = v.p <= 0 || v.p >= 1 ? quer : v.vel + (quer - v.vel) * (1 - Math.exp(-dt / 45));
  v.p = Math.max(0, Math.min(1, v.p + v.vel * dt));
  v.forca = Math.min(1, v.forca + dt / 60);
  return v.p === meta.pra && v.forca === 1;
}
function passo(agora) {
  const dt = calmo.matches ? 1e4 : Math.min(40, antes ? agora - antes : 1000 / 60);
  antes = agora;
  let falta = false;
  for (const v of voos.values()) {
    if (!v.meta) continue;
    if (anda(v, dt)) { v.meta.chegou(); v.meta = null; } else falta = true;
  }
  desenha();
  quadro = falta ? requestAnimationFrame(passo) : 0;
  if (!falta) antes = 0;
}
/** Dá um rumo novo ao voo; o pedido que estava no meio acaba ali. */
const vai = (d) => new Promise((ok) => {
  const v = voos.get(d.id);
  if (!v) return ok();
  v.meta?.chegou();
  v.meta = { ...d, chegou: ok };
  v.modo = d.faz === "borra" ? 2 : 1;
  v.escondido = false;
  v.ms = d.faz === "gota" ? 460 : v.ms;
  quadro ||= requestAnimationFrame(passo);
});
const pintou = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));

const FAZ = {
  /** Uma foto do voo `id` (a de número `i`, de `n`); `mostra`: já aparece no lugar da janela. */
  async foto(d) {
    const [x, y, w, a] = d.tela;
    [canto, k] = [[x, y], d.k];
    // a escala é a da tela pra onde a folha vai: guardada fora das telas, a página enxerga outra
    if (tela.width !== w || tela.height !== a || escala !== k) {
      escala = k;
      [tela.width, tela.height] = [w, a];
      tela.style.width = `${w / k}px`;
      tela.style.height = `${a / k}px`;
      g.viewport(0, 0, w, a);
    }
    if (!voos.has(d.id)) voos.set(d.id, { itens: [], n: d.n_, p: d.mostra ? 0 : 1, vel: 0, forca: 1, modo: 1, t: 0, ms: 460, meta: null, escondido: !d.mostra });
    voos.get(d.id).itens[d.i] = { tex: textura(d), corte: [d.corte[0] / d.w, d.corte[1] / d.a, d.corte[2] / d.w, d.corte[3] / d.a], de: d.de, alvo: d.alvo, daqui: d.daqui };
    desenha();
    await pintou();
  },
  gota: vai, borra: vai, some: vai,
  async limpa(d) {
    const v = voos.get(d.id);
    v?.meta?.chegou();
    v?.itens.forEach((it) => it && g.deleteTexture(it.tex));
    voos.delete(d.id);
    desenha();
    await pintou();
  },
};
if (serve) window.anima?.pronta();  // sem isto o app nem tenta: as janelas fazem do jeito comum
window.anima?.ouve(async (d) => { await FAZ[d.faz]?.(d); window.anima.feito(d.n); });

// a barra da Mesa minimiza e traz de volta pelo servidor: ele avisa aqui, pra janela animar igual
function conecta() {
  const ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => ws.send(JSON.stringify({ t: "capsula", a: "entrei" }));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "capsula-janela") window.anima.janela(m.a, m.h); else if (m.t === "capsula-todas") window.anima.todas(m.a, m.d); };
  ws.onclose = () => setTimeout(conecta, 2000);
}
if (window.anima && location.search.endsWith("principal")) conecta();  // uma folha só: com todas ele faria tudo repetido
