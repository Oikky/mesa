// Fundo das três telas como um desenho só, em cm: a capa desfocada e dois brilhos na cor dela
// (o mesmo de Wall.java no tablet). Medidas de C:\Fundo; y cresce pra baixo.
import { fluidez, vive } from "./relogio.js";

export const SCREENS = {
  meio: { w: 69.7, h: 39.2, x: -12.7, y: 0 },
  note: { w: 34.5, h: 19.4, x: -67.8, y: -9.8 },
  direita: { w: 59.8, h: 33.6, x: 54.1, y: 2.8 },
};
export const ALL = { x0: -85.05, y0: -19.6, w: 169.05, h: 39.2 };  // caixa que envolve as três
const DEFAULT_COR = [196, 83, 47];
const CINZA = [185, 188, 192];  // capa preto e branco, como no tablet (Draw.accent)

export function toScreen(tela, xCm, yCm, ppc) {
  const s = SCREENS[tela];
  return [(xCm - (s.x - s.w / 2)) * ppc, (yCm - (s.y - s.h / 2)) * ppc];
}

/** Cor mais viva da capa (média pesada pela saturação); capa sem cor fica na anterior. */
export function corDaCapa(data, fallback) {
  let r = 0, g = 0, b = 0, sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2]), min = Math.min(data[i], data[i + 1], data[i + 2]);
    const w = ((max - min) / 255) ** 2;
    r += data[i] * w; g += data[i + 1] * w; b += data[i + 2] * w; sum += w;
  }
  return sum > .05 ? [r / sum, g / sum, b / sum].map(Math.round) : fallback;
}

const deHsl = (h, s, l) => [0, 8, 4].map((n) => {
  const k = (n + h / 30) % 12;
  return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
});

/** Quatro cores vivas pras luzes: os tons que mais aparecem na capa, avivados. Capa sem cor nenhuma: azul, violeta e âmbar suaves. */
export function paletaDaCapa(data) {
  const peso = Array(12).fill(0), soma = Array(12).fill(0);
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255], max = Math.max(r, g, b), c = max - Math.min(r, g, b);
    if (c < .1) continue;
    const h = 60 * (max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4), n = Math.min(11, Math.floor(h / 30));
    peso[n] += c * c; soma[n] += c * c * h;
  }
  const tons = [];
  for (const n of peso.map((_, i) => i).sort((a, b) => peso[b] - peso[a])) {
    if (peso[n] < .03 || peso[n] < Math.max(...peso) * .04) break;
    const h = soma[n] / peso[n];
    if (tons.every((t) => Math.min(Math.abs(t - h), 360 - Math.abs(t - h)) > 24)) tons.push(h);
  }
  if (!tons.length) return [[214, .55], [262, .45], [32, .55], [196, .5]].map(([h, s]) => deHsl(h, s, .55));
  // faltou tom: os vizinhos do principal
  for (const d of [28, 332, 50]) if (tons.length < 4) tons.push((tons[0] + d) % 360);
  return tons.slice(0, 4).map((h) => deHsl(h, .86, .55));
}

/** A mesma cor em quatro alturas, uma por luz: clara, a própria, escura e um pouco clara. */
export function tonsDaCor(cor) {
  const claro = (q) => cor.map((v) => Math.round(v + (255 - v) * q));
  return [claro(.32), cor, cor.map((v) => Math.round(v * .42)), claro(.12)];
}

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export function fundo(canvas, tela, onCor) {
  const g = canvas.getContext("2d", { alpha: false });  // opaco: a placa não mistura com o que tem atrás
  let ppc = 1, src = null, cur = { cor: read(), art: null }, prev = null, at = 0, timer = 0;

  function read() {
    try { return JSON.parse(localStorage.getItem("cor")) || DEFAULT_COR; } catch { return DEFAULT_COR; }
  }

  function apply(cor, art, paleta) {
    prev = cur;
    cur = { cor, art };
    at = performance.now();
    localStorage.setItem("cor", JSON.stringify(cor));
    onCor?.(cor, paleta);
    document.documentElement.style.setProperty("--cor", cor.join(" "));
    // só desenha enquanto troca de cor: parado, o Windows não recompõe a tela e o mouse fica livre
    clearInterval(timer);
    if (fluidez() === "leve") timer = setInterval(() => { if (!troca()) clearInterval(timer); }, 33); else vive(troca);
  }
  const troca = () => { frame(); return performance.now() - at <= 1700; };

  function layer({ cor, art }, t, alpha) {
    const s1 = Math.sin(t * 2 * Math.PI / 23), c1 = Math.cos(t * 2 * Math.PI / 31), s2 = Math.sin(t * 2 * Math.PI / 41);
    const at2 = (x, y) => toScreen(tela, ALL.x0 + ALL.w * x, ALL.y0 + ALL.h * y, ppc);
    if (art) {
      const [x, y] = at2(-.02 + .012 * c1, -.04 + .012 * s2);
      g.globalAlpha = alpha * (.34 + .06 * s1);
      g.drawImage(art, x, y, ALL.w * 1.04 * ppc, ALL.h * 1.08 * ppc);
    }
    g.globalAlpha = alpha;
    const glow = (x, y, radius, color, a) => {
      const [px, py] = at2(x, y), grad = g.createRadialGradient(px, py, 0, px, py, ALL.w * radius * ppc);
      grad.addColorStop(0, rgba(color, a));
      grad.addColorStop(1, rgba(color, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, canvas.width, canvas.height);
    };
    glow(.3 + .05 * c1, .25 + .06 * s1, .34, cor, .5);
    glow(.76 + .06 * s2, .78 + .05 * c1, .3, cor.map((v) => Math.round(v * .7)), .55);
    g.globalAlpha = 1;
  }

  function frame() {
    const t = 0;  // brilho parado: animado ele pesava na placa o tempo todo
    let f = Math.min(1, (performance.now() - at) / 1600);
    f = f * f * (3 - 2 * f);
    g.fillStyle = "#000";
    g.fillRect(0, 0, canvas.width, canvas.height);
    if (prev && f < 1) layer(prev, t, 1 - f);
    layer(cur, t, f < 1 && prev ? f : 1);
    // escurece embaixo, como no tablet
    const shade = g.createLinearGradient(0, canvas.height * .45, 0, canvas.height);
    shade.addColorStop(0, "#0000");
    shade.addColorStop(1, "#000b");
    g.fillStyle = shade;
    g.fillRect(0, 0, canvas.width, canvas.height);
  }

  document.documentElement.style.setProperty("--cor", cur.cor.join(" "));

  return {
    cor: () => cur.cor,
    // desenha em metade da resolução: em 1/8 o pontilhado do degradê esticava junto e virava um tracejado
    resize() {
      canvas.width = Math.ceil(innerWidth / 2);
      canvas.height = Math.ceil(innerHeight / 2);
      ppc = canvas.width / SCREENS[tela].w;
      frame();
    },
    media(d) {
      const url = d?.art || null;
      if (url === src) return;
      src = url;
      if (!url) return apply(cur.cor, null);
      const img = new Image();
      img.onload = () => {
        if (url !== src) return;
        const small = document.createElement("canvas");
        small.width = small.height = 24;
        const sg = small.getContext("2d", { willReadFrequently: true });  // na memória: ler da placa esperava ela terminar o resto
        sg.drawImage(img, 0, 0, 24, 24);
        const pontos = sg.getImageData(0, 0, 24, 24).data, cor = corDaCapa(pontos, CINZA);
        // reduzir a 8 px e esticar já borra a capa, sem ctx.filter
        const blur = document.createElement("canvas");
        blur.width = 8; blur.height = 4;
        blur.getContext("2d").drawImage(img, 0, 0, 8, 4);
        apply(cor, blur, paletaDaCapa(pontos));
      };
      img.src = url;
    },
  };
}
