// Contas da grade: nada de DOM aqui (testado em tests/desk.test.mjs).
export const snap = (px, cellPx) => Math.round(px / cellPx);

export function fits(items, it, cols, rows) {
  if (it.x < 0 || it.y < 0 || it.x + it.w > cols || it.y + it.h > rows) return false;
  return items.every((o) => o.id === it.id ||
    it.x + it.w <= o.x || o.x + o.w <= it.x || it.y + it.h <= o.y || o.y + o.h <= it.y);
}

/** Lugar livre mais perto de onde o item foi solto (null se não cabe em lugar nenhum). */
export function nearest(items, it, cols, rows) {
  let best = null, dist = Infinity;
  for (let y = 0; y + it.h <= rows; y++) {
    for (let x = 0; x + it.w <= cols; x++) {
      const d = (x - it.x) ** 2 + (y - it.y) ** 2;
      if (d < dist && fits(items, { ...it, x, y }, cols, rows)) { best = { ...it, x, y }; dist = d; }
    }
  }
  return best;
}
