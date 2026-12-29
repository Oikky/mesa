// A conta da fila do Palco (Win+Tab), sem DOM: tamanho e lugar de cada janela.
const VAO = 26, DISCO = .46;  // px entre elas; quanto do disco aparece (fração do diâmetro)

/** `js` = [{ w, a, toca }] (medidas da janela). Devolve [{ x, w, a }] em px. Coube tudo (encolhendo até 70%): a fila fica
 *  no centro; não coube: a escolhida fica no centro e o resto passa das bordas. */
export function arruma(js, sel, lw, la, k = 1) {
  let x = 0;
  const r = js.map((j, i) => {
    const prop = Math.min(2.2, Math.max(.5, j.w / j.a)), alto = i === sel ? la * .66 : la * .25;
    const w = Math.min(alto * prop, lw * (i === sel ? .46 : .16)) * k, a = w / prop, cx = x;
    x += w + VAO + (j.toca ? a * .94 * DISCO : 0);
    return { x: cx, w, a };
  });
  const total = x - VAO, m = r[sel];
  if (k > .7 && total > lw - 2 * VAO) return arruma(js, sel, lw, la, Math.max(.7, k - .05));
  const desvio = total <= lw - 2 * VAO || !m ? (lw - total) / 2 : lw / 2 - (m.x + m.w / 2);
  return r.map((q) => ({ ...q, x: q.x + desvio }));
}
