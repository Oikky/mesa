// Contas da grade: nada de DOM aqui (testado em tests/desk.test.mjs).
export const snap = (px, cellPx) => Math.round(px / cellPx);

export function fits(items, it, cols, rows) {
  if (it.x < 0 || it.y < 0 || it.x + it.w > cols || it.y + it.h > rows) return false;
  return items.every((o) => o.id === it.id ||
    it.x + it.w <= o.x || o.x + o.w <= it.x || it.y + it.h <= o.y || o.y + o.h <= it.y);
}
