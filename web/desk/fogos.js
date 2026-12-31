// Fogos da virada: um canvas só, por cima da tela inteira, por 40 segundos. O show é sorteado antes de começar e tudo anda
// por conta (a posição sai do tempo): nada é criado a cada quadro, e tapado por uma janela ele para e volta no ponto certo.
import { quadros } from "./relogio.js";

export const DURA = 40, TETO = 900;  // segundos, contados do zero; e faíscas acesas ao mesmo tempo
const SOBE = 1.35, SOME = 1.6;       // quanto o foguete leva pra subir, e o apagar do fim

const sorteio = (s) => () => {
  s = (s + 0x6D2B79F5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// branco, ouro e as vivas; depois delas vem a cor da capa, avivada
const CORES = [[255, 246, 232], [255, 186, 78], [255, 66, 84], [78, 146, 255], [62, 236, 138], [186, 98, 255], [58, 222, 255], [255, 122, 44], [255, 78, 190]];
const BRANCO = 0, OURO = 1, CAPA = CORES.length;
const aviva = (c) => {
  const a = Math.max(...c), b = Math.min(...c);
  return a - b < 24 ? [214, 226, 255] : c.map((v) => 48 + (v - b) / (a - b) * 207);
};

// o jeito de cada um: faíscas, raio (px numa tela de 1080), atrito (1/s), queda (px/s), vida (s) e a cauda (s)
const TIPOS = {
  esfera: { n: 120, r: 290, k: 2.2, cai: 80, vida: 2.35, cauda: .2 },
  anel: { n: 84, r: 270, k: 2.3, cai: 66, vida: 2.1, cauda: .13 },
  chorao: { n: 96, r: 310, k: 1.45, cai: 150, vida: 3.2, cauda: .22 },
};

/** O show, em ordem: { t (s depois do zero), tipo, x, y (0 a 1), tam, n, cor, cor2, vira (muda de cor no meio), estala, i (a primeira faísca) }. */
export function roteiro(semente) {
  const r = sorteio(semente), l = [], de = r(), viva = () => (r() < .3 ? CAPA : 2 + Math.floor(r() * (CAPA - 2)));
  let vez = 0;
  const lado = () => .1 + .8 * ((de + .618034 * vez++) % 1);  // a proporção áurea espalha: nenhum cai em cima do anterior
  const poe = (t, tipo, x, y, tam = 1, n = TIPOS[tipo].n, cor = tipo === "chorao" ? OURO : viva()) => {
    let cor2 = viva();
    if (cor2 === cor) cor2 = tipo === "chorao" ? BRANCO : OURO;
    l.push({ t, tipo, x, y, tam, n, cor, cor2, vira: tipo === "esfera" && r() < .4, estala: r() < .4, vida: TIPOS[tipo].vida * (.85 + .15 * tam),
      torce: r() * Math.PI, sai: x + (r() - .5) * .16, i: 0 });
  };
  const dupla = (t, tipo, tam, n) => {  // dois iguais, espelhados
    const x = .14 + .2 * r(), y = .2 + .16 * r(), cor = viva();
    poe(t, tipo, x, y, tam, n, cor);
    poe(t + .1, tipo, 1 - x, y, tam, n, cor);
  };
  // a virada: o primeiro estoura no zero, e os outros abrem dos lados
  poe(0, "esfera", .5, .3, 1.35, 170, CAPA);
  poe(.3, "esfera", .23, .36, 1.05);
  poe(.55, "esfera", .77, .34, 1.05);
  poe(1.05, "chorao", .5, .2, 1.15);
  for (let t = 2, i = 0; t < 29.6; i++) {
    const alto = .15 + .27 * r(), calmo = t > 11 && t < 19;  // no meio, mais devagar e mais ouro
    if (i % 5 === 2) dupla(t, i % 2 ? "esfera" : "anel", .88, i % 2 ? 90 : 72);
    else if (calmo ? i % 2 : i % 6 === 4) poe(t, "chorao", lado(), .13 + .13 * r(), 1.05 + .3 * r());
    else poe(t, i % 4 === 1 ? "anel" : "esfera", lado(), alto, .85 + .4 * r());
    t += calmo ? .86 : .64;
  }
  // o final: respira um segundo, enche o céu, e fecha com três chorões de ouro
  for (let t = 30.9, i = 0; t < 36.3; t += .27, i++) poe(t, i % 4 === 3 ? "anel" : "esfera", lado(), .13 + .36 * r(), .76 + .4 * r(), 78);
  for (const [j, x] of [.2, .8, .5].entries()) poe(36.5 + j * .22, "chorao", x, .19 - .04 * (j === 2), 1.45, 120);
  l.sort((a, b) => a.t - b.t);
  let i = 0;
  for (const b of l) { b.i = i; i += b.n; }
  return l;
}
/** Quantas faíscas estão acesas em `t`. */
export const acesas = (show, t) => show.reduce((s, b) => s + (t >= b.t && t < b.t + b.vida ? b.n : 0), 0);

/** As faíscas do show inteiro, sorteadas uma vez: pra onde vão (raio 1), quanto vivem, a fase do piscar e as duas cores. */
function faiscas(show, semente) {
  const r = sorteio(semente), total = show.reduce((s, b) => s + b.n, 0), f32 = () => new Float32Array(total), u8 = () => new Uint8Array(total);
  const f = { x: f32(), y: f32(), vida: f32(), fase: f32(), cor: u8(), depois: u8() };
  for (const b of show) {
    const co = Math.cos(b.torce), se = Math.sin(b.torce), miolo = b.tipo === "anel" ? 4 : b.tipo === "esfera" && !b.vira ? 3 : 0;
    for (let j = 0; j < b.n; j++) {
      const i = b.i + j, dentro = miolo && j % miolo === miolo - 1;  // uma bola menor, de outra cor, no meio
      let x, y;
      if (b.tipo === "anel" && !dentro) {
        const a = j / b.n * 2 * Math.PI + r() * .03;
        x = Math.cos(a); y = Math.sin(a) * .36;
      } else {  // espalhadas por igual numa bola, vista de frente
        const z = 1 - 2 * (j + .5) / b.n, a = j * 2.399963 + r() * .5, q = Math.sqrt(1 - z * z);
        x = Math.cos(a) * q; y = z;
      }
      const v = (b.tipo === "chorao" ? .5 + .5 * r() : .92 + .1 * r()) * (dentro ? .45 : 1);
      f.x[i] = (x * co - y * se) * v;
      f.y[i] = (x * se + y * co) * v;
      f.vida[i] = .74 + .26 * r();
      f.fase[i] = r() * 6.28;
      f.cor[i] = dentro ? b.cor2 : b.cor;
      f.depois[i] = b.vira ? b.cor2 : f.cor[i];
    }
  }
  return f;
}

const RISCO = 64, GROSSO = 16, LUZ = 64;
/** Um desenho só com tudo que se repete, uma linha por cor: o risco (some à esquerda, cabeça branca à direita) e a luz redonda. */
function moldes(cores) {
  const c = Object.assign(document.createElement("canvas"), { width: RISCO + LUZ, height: LUZ * cores.length }), g = c.getContext("2d");
  const img = g.createImageData(c.width, c.height), px = img.data;
  const ponto = (x, y, cor, forca, branco) => {
    const i = (y * c.width + x) * 4;
    for (let k = 0; k < 3; k++) px[i + k] = cor[k] + (255 - cor[k]) * branco;
    px[i + 3] = 255 * Math.min(1, forca);
  };
  cores.forEach((cor, n) => {
    for (let y = 0; y < GROSSO; y++) for (let x = 0; x < RISCO; x++) {
      const dy = (y + .5) / GROSSO * 2 - 1, l = (x + .5) / (RISCO - 8), d = Math.hypot((x + .5 - RISCO + 8) / 8, dy);
      const cauda = l < 1 ? l ** 1.6 * Math.exp(-dy * dy * (11 - 4 * l)) : 0, cabeca = Math.exp(-d * d * 5);
      ponto(x, n * LUZ + y, cor, Math.max(cauda * .85, cabeca) * Math.min(1, (1 - Math.abs(dy)) * 3), Math.min(1, cabeca * cabeca * .9 + (l < 1 ? cauda ** 3 * .35 : 0)));
    }
    for (let y = 0; y < LUZ; y++) for (let x = 0; x < LUZ; x++) {
      const d = Math.hypot(x + .5 - LUZ / 2, y + .5 - LUZ / 2) / (LUZ / 2);
      ponto(RISCO + x, n * LUZ + y, cor, d < 1 ? (.55 * Math.exp(-d * d * 5) + .45 * Math.exp(-d * d * 40)) * (1 - d * d) : 0, Math.exp(-d * d * 60) * .9);
    }
  });
  g.putImageData(img, 0, 0);
  return c;
}

let tocando = false;
/** Prepara o show da virada em `alvo` (ms) e solta na hora: o primeiro foguete sobe antes, pra estourar no zero. Chamar uns
 *  segundos antes, com a tela parada: criar o canvas atrasa um quadro. */
export function fogos(alvo) {
  if (tocando) return;
  tocando = true;
  const semente = Math.floor(alvo / 60000) + 7919 * ["meio", "direita", "note"].indexOf(document.documentElement.dataset.tela);  // cada tela tem o seu
  const show = roteiro(semente), f = faiscas(show, semente + 1);
  const capa = (getComputedStyle(document.documentElement).getPropertyValue("--cor").match(/[\d.]+/g) || [196, 83, 47]).slice(0, 3).map(Number);
  const folha = moldes([...CORES, aviva(capa)]), tela = document.createElement("canvas"), c = tela.getContext("2d");
  const dpr = Math.min(1, devicePixelRatio), w = tela.width = Math.round(innerWidth * dpr), a = tela.height = Math.round(innerHeight * dpr), u = a / 1080;
  tela.className = "fogos";
  tela.setAttribute("aria-hidden", "true");
  document.getElementById("grade").append(tela);

  // um risco de (x0, y0) até (x1, y1), com a cabeça no fim
  const risco = (cor, x0, y0, x1, y1, grosso, alfa) => {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || .01, sx = (l + grosso * .5) / (RISCO - 4) / l, sy = grosso / GROSSO / l;
    c.globalAlpha = alfa;
    c.setTransform(dx * sx, dy * sx, -dy * sy, dx * sy, x1, y1);
    c.drawImage(folha, 0, cor * LUZ, RISCO, GROSSO, 8 - RISCO, -GROSSO / 2, RISCO, GROSSO);
  };
  const reto = () => c.setTransform(1, 0, 0, 1, 0, 0);
  const luz = (cor, x, y, tam, alfa) => {
    c.globalAlpha = alfa;
    c.drawImage(folha, RISCO, cor * LUZ, LUZ, LUZ, x - tam / 2, y - tam / 2, tam, tam);
  };

  const sobeX = (b, p) => (b.sai + (b.x - b.sai) * p) * w + Math.sin(p * 8 + b.torce * 9) * 4 * u * (1 - p);
  const sobeY = (b, p) => a * (1.03 + (b.y - 1.03) * p * (2 - p));
  function foguete(b, p, some) {
    const x = sobeX(b, p), y = sobeY(b, p), de = Math.max(0, p - .15);
    risco(OURO, sobeX(b, de), sobeY(b, de), x, y, 11 * u, .9 * some * (1 - .4 * p));
    reto();
    luz(OURO, x, y, 40 * u, .7 * some);
    for (let j = 0; j < 18; j++) {  // as brasas que ele larga pelo caminho: caem e apagam
      const q = Math.floor(p * 44) - j, ida = q / 44, idade = (p - ida) * SOBE;
      if (ida <= 0 || idade > .5) break;
      const vai = Math.sin(q * 12.9898 + b.torce * 40) * 30 * u;
      luz(OURO, sobeX(b, ida) + vai * idade, sobeY(b, ida) + 110 * u * idade * idade + 6 * u, (13 - 12 * idade) * u, .9 * some * (1 - idade / .5) * (.6 + .4 * Math.sin(q * 7.3 + p * 90)));
    }
  }

  function estouro(b, t, some) {
    const T = TIPOS[b.tipo], r = T.r * b.tam * u, x0 = b.x * w, y0 = b.y * a, k = T.k, cai = T.cai * u, longo = b.tipo === "chorao";
    // onde a bola inteira está agora e no fim da cauda: a conta pesada é uma por estouro, não por faísca
    const abre = (s) => 1 - Math.exp(-k * s), desce = (s) => y0 + cai * (s - abre(s) / k);
    const t1 = Math.max(0, t - T.cauda), t2 = Math.max(0, t1 - T.cauda), t3 = Math.max(0, t2 - T.cauda);
    const e0 = abre(t) * r, e1 = abre(t1) * r, e2 = abre(t2) * r, e3 = abre(t3) * r, g0 = desce(t), g1 = desce(t1), g2 = desce(t2), g3 = desce(t3);
    const nasce = some * Math.min(1, .2 + t * 7), quente = Math.max(0, 1 - t / .3), firme = longo ? .35 : .5;
    for (let passada = 0; passada < 2; passada++) {  // primeiro as caudas, depois as cabeças: assim a tela gira uma vez só
      if (passada) reto();
      for (let i = b.i, fim = b.i + b.n; i < fim; i++) {
        const p = t / (b.vida * f.vida[i]);
        if (p >= 1) continue;
        let alfa = nasce * (p < firme ? 1 : ((1 - p) / (1 - firme)) ** 1.25);
        if (p > firme) alfa *= .66 + .34 * Math.sin(f.fase[i] + t * 31);
        if (alfa < .02) continue;
        const vx = f.x[i], vy = f.y[i], cor = p > .46 ? f.depois[i] : f.cor[i], x = x0 + vx * e0, y = g0 + vy * e0, grosso = (longo ? 8.5 : 12) * u * (1 - .45 * p);
        if (passada) {
          luz(cor, x, y, grosso * 2.3, alfa);
          if (quente) luz(BRANCO, x, y, grosso * 1.5, alfa * quente);
          else if (b.estala && p > .55 && Math.sin(f.fase[i] * 57 + Math.floor(t * 22) * 2.4) > .55) luz(BRANCO, x, y, grosso * 3.4, some * (1 - p) * 1.6);
          continue;
        }
        const xa = x0 + vx * e1, ya = g1 + vy * e1;
        if (Math.abs(x - xa) + Math.abs(y - ya) > 5 * u) risco(cor, xa, ya, x, y, grosso, alfa * .9);
        if (!longo) continue;
        const xb = x0 + vx * e2, yb = g2 + vy * e2;  // a cauda comprida faz a curva: em três pedaços
        risco(cor, xb, yb, xa, ya, grosso * .8, alfa * .5);
        risco(cor, x0 + vx * e3, g3 + vy * e3, xb, yb, grosso * .6, alfa * .24);
      }
    }
    if (t > .7) return;  // o clarão, e a luz dele no resto do céu
    luz(b.cor, x0, y0, r * 6, .26 * some * Math.exp(-t / .2));
    luz(b.cor, x0, y0, r * (1.1 + 2 * t), .95 * some * Math.exp(-t / .12));
    luz(BRANCO, x0, y0, r * .6, .9 * some * Math.exp(-t / .05));
  }

  const pinta = (t) => {
    reto();
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, w, a);
    c.globalCompositeOperation = "lighter";
    const some = Math.min(1, (DURA - t) / SOME);
    for (let j = 0; j < show.length; j++) {
      const b = show[j];
      if (t < b.t - SOBE) break;
      if (t < b.t) foguete(b, 1 - (b.t - t) / SOBE, some);
      else if (t < b.t + b.vida) estouro(b, t - b.t, some);
    }
  };
  const fim = () => { tela.remove(); tocando = false; };
  luz(BRANCO, 0, 0, 1, .01);  // a primeira vez que o molde é usado custa caro: agora, com tudo parado
  setTimeout(() => {
    const zero = performance.now() + alvo - Date.now(), guarda = setTimeout(fim, alvo - Date.now() + DURA * 1000 + 500);  // tapado até o fim: some do mesmo jeito
    let visto = 0;
    quadros((_, agora) => {
      const t = (agora - zero) / 1000;
      if (!tela.isConnected) return false;
      if (t >= DURA) { clearTimeout(guarda); fim(); return false; }
      if (agora - visto < 13) return true;  // num monitor de 100 ou 144 Hz, um quadro sim e um não: as telas dividem o mesmo processo
      visto = agora;
      pinta(t);
      return true;
    });
  }, Math.max(0, alvo - Date.now() - SOBE * 1000 - 100));
}
