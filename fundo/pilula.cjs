// O desenho da cápsula, ponto a ponto, sem página nem fonte: sai liso em qualquer escala e cada janela pode ter a sua.
// E o olho dela: acha os três botões na foto de um programa que desenha os dele e não conta pra ninguém (Discord).

const segmento = (x, y, [a, b, c, d]) => {
  const vx = c - a, vy = d - b, t = Math.max(0, Math.min(1, ((x - a) * vx + (y - b) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(x - a - vx * t, y - b - vy * t);
};
/** Distância até a borda de um retângulo de cantos redondos (negativa por dentro): centro, meias medidas e raio. */
const caixa = (x, y, cx, cy, mw, mh, raio) => {
  const dx = Math.abs(x - cx) - mw + raio, dy = Math.abs(y - cy) - mh + raio;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - raio;
};
const cobre = (d) => Math.max(0, Math.min(1, .5 - d));

// ícones do Lucide, na caixa de 24 deles: `l` são traços, `c` uma caixa vazada
const traco = (...p) => p.slice(1).map((q, i) => [...p[i], ...q]);
const ICONES = {
  min: { l: traco([6, 9], [12, 15], [18, 9]) },
  max: { l: [[10, 4, 10, 8], [2, 8, 22, 8], [6, 4, 6, 8]], c: [12, 12, 10, 8, 2] },
  volta: { l: traco([4, 16], [2.6, 15.4], [2, 14], [2, 4], [2.6, 2.6], [4, 2], [14, 2], [15.4, 2.6], [16, 4]), c: [15, 15, 7, 7, 2] },
  fecha: { l: [[18, 6, 6, 18], [6, 6, 18, 18]] },
};

/** A pílula em BGRA (cor já multiplicada pelo alfa, como o Windows quer). `botoes`: { ic, x (centro), v (0 a 1, o mouse em
 *  cima; mais que 1, apertado) }, da esquerda pra direita; `ponta`: quanto ela passa dos centros das pontas. O resto da imagem fica quase
 *  transparente: não se vê, mas ainda pega o clique. */
function desenha({ w, a, k, meio, alto, ponta, botoes, forte = 1 }) {
  const px = Buffer.alloc(w * a * 4), raio = alto / 2, e = .625 * k, r0 = Math.min(12 * k, raio - 2 * k);
  const x0 = botoes[0].x - ponta, x1 = botoes[botoes.length - 1].x + ponta;
  for (let i = 3; i < px.length; i += 4) px[i] = 1;
  for (let y = Math.max(0, Math.floor(meio - raio)); y < Math.min(a, Math.ceil(meio + raio)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, Math.ceil(x1)); x++) {
      const X = x + .5, Y = y + .5, borda = caixa(X, Y, (x0 + x1) / 2, meio, (x1 - x0) / 2, raio, raio), forma = cobre(borda);
      if (!forma) continue;
      let r = 11, g = 10, b = 11;
      const poe = (R, G, B, q) => { r += (R - r) * q; g += (G - g) * q; b += (B - b) * q; };
      poe(255, 255, 255, .19 * cobre(Math.abs(borda + .5 * k) - .5 * k));
      const n = botoes.find((q) => Math.abs(X - q.x) <= 14 * k);
      if (n) {
        const roda = cobre(caixa(X, Y, n.x, meio, 12 * k, r0, r0)), ic = ICONES[n.ic], ux = (X - n.x) / e + 12, uy = (Y - meio) / e + 12;
        poe(255, 255, 255, roda * .09);
        if (n.v && n.ic !== "fecha") poe(255, 255, 255, roda * .22 * n.v);
        else if (n.v) { poe(196, 43, 28, roda * Math.min(1, n.v)); poe(0, 0, 0, roda * .4 * Math.max(0, n.v - 1)); }  // apertado escurece
        let d = ic.c ? Math.abs(caixa(ux, uy, ...ic.c)) : 99;
        for (const s of ic.l) d = Math.min(d, segmento(ux, uy, s));
        poe(255, 255, 255, cobre((d - 1) * e) * (forte + (1 - forte) * n.v));
      }
      const i = (y * w + x) * 4;
      px[i] = b * forma;
      px[i + 1] = g * forma;
      px[i + 2] = r * forma;
      px[i + 3] = Math.max(1, 255 * forma);
    }
  }
  return px;
}

/** Acha minimizar, maximizar e fechar na foto (BGRA) do canto de cima da janela: um traço deitado e dois desenhos
 *  quadrados, na mesma altura e com o mesmo espaço entre eles. Devolve os centros { x: [min, max, fecha], y } ou null. */
function enxerga(px, w, a, k) {
  const luz = new Float32Array(w * a), tinta = new Uint8Array(w * a), pecas = [];
  for (let i = 0; i < luz.length; i++) luz[i] = px[i * 4] * .114 + px[i * 4 + 1] * .587 + px[i * 4 + 2] * .299;
  for (let y = 0; y < a; y++) {
    const fundo = [...luz.subarray(y * w, y * w + w)].sort((p, q) => p - q)[w >> 1];
    for (let x = 0; x < w; x++) tinta[y * w + x] = Math.abs(luz[y * w + x] - fundo) > 38 ? 1 : 0;
  }
  for (let i = 0; i < tinta.length; i++) {
    if (!tinta[i]) continue;
    const fila = [i];
    let l = w, t = a, r = 0, b = 0;
    tinta[i] = 0;
    while (fila.length) {
      const p = fila.pop(), x = p % w, y = (p - x) / w;
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
        const X = x + dx, Y = y + dy, q = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < a && tinta[q]) { tinta[q] = 0; fila.push(q); }
      }
    }
    pecas.push({ x: (l + r + 1) / 2, y: (t + b + 1) / 2, w: r - l + 1, a: b - t + 1 });
  }
  const cabe = (v) => v >= 6 * k && v <= 15 * k, cheias = pecas.filter((p) => cabe(p.w) && cabe(p.a)).sort((p, q) => q.x - p.x);
  for (const f of cheias) for (const m of cheias) {
    const passo = f.x - m.x;
    if (passo < 20 * k || passo > 64 * k || Math.abs(f.y - m.y) > 2 * k) continue;
    const n = pecas.find((p) => cabe(p.w) && p.a <= 3 * k && Math.abs(m.x - p.x - passo) <= 2 * k && Math.abs(p.y - m.y) <= 5 * k);
    if (n) return { x: [n.x, m.x, f.x], y: f.y };
  }
  return null;
}

module.exports = { desenha, enxerga };
