// O relógio de dia e noite, na ideia do do Minecraft: um disco metade céu, metade noite, que vai virando. O que está no
// alto é agora; dá pra ver quanto falta pra virar.
const TAU = 2 * Math.PI;
const min = (t, falta) => { const m = /^(\d\d):(\d\d)$/.exec(t || ""); return m ? m[1] * 60 + Number(m[2]) : falta; };

/** Onde o dia está. `v` = volta do disco (0 nascer, .5 pôr do sol, 1 nascer de novo); `falta` = minutos pra virar. */
export function volta(agora, nasce, poe) {
  const n = min(nasce, 360), p = min(poe, 1080), m = agora.getHours() * 60 + agora.getMinutes() + agora.getSeconds() / 60;
  const dia = m >= n && m < p, claro = p - n, escuro = 1440 - claro, passou = dia ? m - n : (m - p + 1440) % 1440;
  return { dia, v: dia ? passou / claro / 2 : .5 + passou / escuro / 2, falta: Math.ceil((dia ? claro : escuro) - passou) };
}

export function texto({ dia, falta }) {
  const h = Math.floor(falta / 60), m = falta % 60;
  return `${dia ? "anoitece" : "amanhece"} em ${h ? `${h} h${m ? ` ${String(m).padStart(2, "0")}` : ""}` : `${m} min`}`;
}

// o céu em volta do disco, da volta 0 (nascer) à 1: âmbar de dia, azul de noite, com a virada curta entre os dois
const CEU = [[0, "#cf5a3a"], [.02, "#e8702f"], [.09, "#f58f31"], [.25, "#ffb950"], [.41, "#f58f31"], [.48, "#e8702f"], [.5, "#cf5a3a"], [.515, "#8f4a68"], [.54, "#3f5590"],
  [.6, "#235391"], [.75, "#143f78"], [.9, "#235391"], [.96, "#3f5590"], [.985, "#8f4a68"], [1, "#cf5a3a"]];
// sorteio sempre igual: estrelas e nuvens não pulam de lugar a cada desenho
const sorte = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const bolinha = (g, x, y, a, b = a, giro = 0) => { g.beginPath(); g.ellipse(x, y, a, b, giro, 0, TAU); g.fill(); };
/** Degradê redondo em (x, y), de raio r. */
function halo(g, x, y, r, cores) {
  const d = g.createRadialGradient(x, y, 0, x, y, r);
  for (const [q, cor] of cores) d.addColorStop(q, cor);
  g.fillStyle = d;
  bolinha(g, x, y, r);
}

const LUA = { luz: "255,244,214", corpo: ["#fffaea", "#f7ecd0", "#dcc9a4"], mancha: "150,132,112" };
const SOL = { luz: "255,206,104", corpo: ["#fff0b0", "#ffd061", "#f3a02c"], mancha: "214,122,30" };
/** A mesma bola grande nos dois céus, como na pintura: de um lado lua, do outro sol. */
function astro(g, x, y, r, { luz, corpo, mancha }) {
  g.globalCompositeOperation = "screen";
  halo(g, x, y, r * 4.6, [[0, `rgba(${luz},.6)`], [.25, `rgba(${luz},.34)`], [.55, `rgba(${luz},.1)`], [1, `rgba(${luz},0)`]]);
  g.globalCompositeOperation = "source-over";
  halo(g, x, y, r, [[0, corpo[0]], [.62, corpo[1]], [.94, corpo[2]], [1, corpo[2]]]);
  g.save();
  g.beginPath();
  g.arc(x, y, r * .99, 0, TAU);
  g.clip();
  // mares: manchas largas e macias, e por cima umas pinceladas menores
  g.filter = `blur(${r * .07}px)`;
  for (const [a, b, w, h, giro, f] of [[-.3, -.36, .34, .24, .5, .5], [.16, -.3, .3, .2, -.4, .44], [-.5, .08, .2, .34, .2, .4], [.4, .06, .24, .3, .6, .42], [-.1, .22, .3, .16, .2, .26], [.12, .6, .3, .12, -.2, .26], [.56, -.42, .12, .16, 0, .34]]) {
    g.fillStyle = `rgba(${mancha},${f})`;
    bolinha(g, x + a * r, y + b * r, w * r, h * r, giro);
  }
  g.filter = `blur(${r * .025}px)`;
  for (let i = 0; i < 60; i++) {
    const a = sorte(i + 10) * TAU, q = Math.sqrt(sorte(i + 80)) * r * .95, t = r * (.03 + .07 * sorte(i + 150));
    g.fillStyle = i % 2 ? `rgba(255,255,245,${.1 + .2 * sorte(i + 220)})` : `rgba(${mancha},${.08 + .16 * sorte(i + 220)})`;
    bolinha(g, x + Math.cos(a) * q, y + Math.sin(a) * q, t * 1.5, t, a);
  }
  g.restore();
}

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), mistura = (p, q, t) => p.map((x, i) => x + (q[i] - x) * t);
const degrau = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TABELA = Float32Array.from({ length: 4096 }, (_, i) => sorte(i + 7000));
/** Ruído macio que dá a volta em `p` (o céu é um círculo: sem isso apareceria uma emenda). */
function ruido(x, y, p) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const t = (m, n) => TABELA[(((m % p) + p) % p * 57 + n * 131) & 4095];
  return (t(i, j) * (1 - a) + t(i + 1, j) * a) * (1 - b) + (t(i, j + 1) * (1 - a) + t(i + 1, j + 1) * a) * b;
}
const DIA = ["#b5432c", "#ef8439", "#ffe0a2"].map(hex), NOITE = ["#143463", "#4274ad", "#cfdfea"].map(hex), VIRADA = ["#6b3b62", "#d77258", "#ffcf9c"].map(hex);
/** Nuvens pintadas: compridas em volta do centro, escuras por dentro e claras na beirada virada pro astro. Pequenas e
 *  esticadas depois (são macias), pra conta sair rápida. */
function nuvens(lado, dist, r) {
  const n = 560, c = document.createElement("canvas"), g = c.getContext("2d"), img = g.createImageData(n, n), m = n / 2, k = lado / n;
  c.width = c.height = n;
  const massa = (q, d) => {
    let soma = 0, f = 1, peso = .5;
    for (let o = 0; o < 5; o++) { soma += peso * ruido(q * 9 * f, d * 4.2 * f + o * 17, 9 * f); f *= 2; peso *= .52; }
    return soma;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (x - m) / m, dy = (y - m) / m, d = Math.hypot(dx, dy);
    if (d > 1.02) continue;
    const q = (Math.atan2(dx, -dy) / TAU + 1) % 1, dia = q < .5, a = ((dia ? .25 : .75)) * TAU;
    // vetor até o astro deste lado, pra saber de onde vem a luz
    const lx = (Math.sin(a) * dist / k / m) - dx, ly = (-Math.cos(a) * dist / k / m) - dy, longe = Math.hypot(lx, ly), perto = longe * m * k / r;
    const torto = massa(q + .31, d + 3) - .48, aqui = massa(q, d + torto * .16);
    // some no meio do disco e em volta do astro, que fica quase limpo
    const corte = .435 + .15 * (1 - degrau(.12, .5, d)) + .13 * (1 - degrau(1, 2.1, perto)), tem = degrau(corte, corte + .2, aqui);
    if (tem < .01) continue;
    const luz = aqui - massa(((q + (dia ? .25 - q : .75 - q) * .035) + 1) % 1, d + (dist / k / m - d) * .07 + torto * .16);
    const claro = Math.min(1, Math.max(0, .4 + luz * 5 + (1 - tem) * .45)), virada = 1 - degrau(.015, .075, Math.min(q, Math.abs(q - .5), 1 - q));
    const cores = (dia ? DIA : NOITE).map((cor, i) => mistura(cor, VIRADA[i], virada)), cor = claro < .5 ? mistura(cores[0], cores[1], claro * 2) : mistura(cores[1], cores[2], claro * 2 - 1);
    img.data.set([...cor.map(Math.round), Math.round(tem * 225)], (y * n + x) * 4);
  }
  g.putImageData(img, 0, 0);
  return c;
}

// o céu inteiro pronto, parado na volta 0: girar é só girar a imagem, e as nuvens são desenhadas uma vez por tamanho
const prontos = new Map();
function folha(raio, [dist, r], estrelas) {
  const chave = [Math.round(raio), Math.round(dist), Math.round(r)].join();
  let c = prontos.get(chave);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = Math.ceil(raio * 2);
  const g = c.getContext("2d"), m = c.width / 2, onde = (q, d) => [m + Math.sin(q * TAU) * d, m - Math.cos(q * TAU) * d];
  const giro = g.createConicGradient(-TAU / 4, m, m);
  for (const [q, cor] of CEU) giro.addColorStop(q, cor);
  g.fillStyle = giro;
  g.fillRect(0, 0, c.width, c.width);
  halo(g, m, m, raio, [[0, "rgba(255,225,190,.2)"], [.5, "rgba(255,225,190,0)"], [1, "rgba(6,12,40,.42)"]]);
  for (let i = 0; i < estrelas; i++) {
    const [x, y] = onde(.56 + sorte(i + 5) * .38, raio * Math.sqrt(.06 + sorte(i + 500) * .94)), t = sorte(i + 900);
    g.fillStyle = `rgba(255,250,235,${.35 + .65 * sorte(i + 1300)})`;
    bolinha(g, x, y, r * (.012 + .034 * t ** 3));
  }
  for (const [q, qual] of [[.25, SOL], [.75, LUA]]) { const [x, y] = onde(q, dist); astro(g, x, y, r, qual); }
  g.imageSmoothingQuality = "high";
  g.drawImage(nuvens(c.width, dist, r), 0, 0, c.width, c.width);
  if (prontos.size > 5) prontos.clear();
  prontos.set(chave, c);
  return c;
}

/** Pinta o céu virado pra `v` (volta()) em torno de (cx, cy). `astro` = [distância, raio] do sol e da lua; `raio` = até onde
 *  vai (o disco, ou a tela inteira no fundo); `estrelas` = quantas. A volta de agora fica no alto. */
export function pinta(g, { cx, cy, v, raio, astro: medidas, estrelas }) {
  const f = folha(raio, medidas, estrelas);
  g.save();
  g.beginPath();
  g.arc(cx, cy, raio, 0, TAU);
  g.clip();
  g.translate(cx, cy);
  g.rotate(-v * TAU);
  g.drawImage(f, -f.width / 2, -f.height / 2);
  g.restore();
}

/** O que não gira, por cima do céu já pintado no canvas `g`: o mar, que reflete o céu de agora, e os morros dos dois lados.
 *  `mar` = a altura do horizonte, de 0 a 1. */
export function paisagem(g, mar, morros = true) {
  const w = g.canvas.width, h = g.canvas.height, y0 = Math.round(h * mar), alto = h - y0;
  g.save();
  g.translate(0, y0 * 2);
  g.scale(1, -1);
  g.drawImage(g.canvas, 0, y0 - alto, w, alto, 0, y0 - alto, w, alto);
  g.restore();
  const fundo = g.createLinearGradient(0, y0, 0, h);
  fundo.addColorStop(0, "rgba(8,14,40,.08)");
  fundo.addColorStop(1, "rgba(8,14,40,.62)");
  g.fillStyle = fundo;
  g.fillRect(0, y0, w, alto);
  // ondinhas: riscos deitados, maiores perto de quem olha
  for (let i = 0; i < 520; i++) {
    const p = sorte(i + 2100) ** 1.5, y = y0 + p * alto, l = w * (.008 + .05 * p) * (.5 + sorte(i + 2700));
    g.fillStyle = i % 3 ? `rgba(8,14,44,${.1 + .16 * sorte(i + 3300)})` : `rgba(255,240,215,${.08 + .2 * sorte(i + 3300)})`;
    bolinha(g, sorte(i + 3900) * w, y, l, h * (.0008 + .0022 * p));
  }
  if (!morros) return;
  // morros: três fileiras de cada lado, a de trás mais clara; descem pro meio, onde o disco nasce
  for (const [n, [altura, ate, cor]] of [[.27, .46, "rgba(40,34,70,.5)"], [.2, .4, "rgba(26,22,48,.72)"], [.13, .33, "rgba(12,12,30,.9)"]].entries()) {
    for (const lado of [0, 1]) {
      const px = (u) => (lado ? w - u * w : u * w);
      g.fillStyle = cor;
      g.beginPath();
      g.moveTo(px(-.01), y0 + 1);
      for (let i = 0; i <= 26; i++) {
        const u = i / 26, s = n * 90 + lado * 45 + i;
        g.lineTo(px(u * ate), y0 - h * altura * (1 - u) ** .8 * (.72 + .28 * Math.sin(u * 9 + n * 2 + lado * 1.7)) * (.86 + .22 * sorte(s + 4500)));
      }
      g.lineTo(px(ate), y0 + 1);
      g.fill();
    }
  }
}

/** O miolo do disco: o céu até a beirada, com o furinho no meio. `lado` em px da tela. */
export function pintaSelo(canvas, v, lado) {
  const n = canvas.width = canvas.height = Math.max(2, Math.round(lado * devicePixelRatio)), g = canvas.getContext("2d");
  pinta(g, { cx: n / 2, cy: n / 2, v, raio: n / 2, astro: [n * .29, n * .125], estrelas: 90 });
  g.fillStyle = "#0c0c0e";
  g.beginPath();
  g.arc(n / 2, n / 2, n * .022, 0, TAU);
  g.fill();
}
