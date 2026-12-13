import { test } from "node:test";
import assert from "node:assert/strict";
import { fits, snap } from "../web/desk/grid.js";

const a = { id: "a", x: 0, y: 0, w: 4, h: 2 };
test("fits recusa sobreposição e borda, aceita encostado", () => {
  assert.equal(fits([a], { id: "b", x: 3, y: 1, w: 3, h: 2 }, 10, 6), false);
  assert.equal(fits([a], { id: "b", x: 8, y: 0, w: 3, h: 2 }, 10, 6), false);
  assert.equal(fits([a], { id: "b", x: -1, y: 3, w: 3, h: 2 }, 10, 6), false);
  assert.equal(fits([a], { id: "b", x: 4, y: 0, w: 3, h: 2 }, 10, 6), true);
  assert.equal(fits([a], { ...a, x: 1 }, 10, 6), true);
});
test("snap arredonda pra célula", () => {
  assert.equal(snap(29, 20), 1);
  assert.equal(snap(31, 20), 2);
});

import { SCREENS, toScreen, corDaCapa } from "../web/desk/fundo.js";

test("o centro de cada tela cai no meio da janela e as telas se continuam", () => {
  for (const [nome, s] of Object.entries(SCREENS)) {
    toScreen(nome, s.x, s.y, 10).forEach((v, i) => assert.ok(Math.abs(v - [s.w, s.h][i] * 5) < 1e-6));
  }
  assert.equal(Math.round(toScreen("meio", -47.55, 0, 10)[0]), 0);
  assert.ok(toScreen("note", -47.55, 0, 10)[0] > SCREENS.note.w * 10);  // já passou da borda do note (vão)
});
test("cor da capa ignora cinza e mantém a última quando é tudo preto", () => {
  const px = (...c) => new Uint8ClampedArray(c.flat());
  const [r, g, b] = corDaCapa(px([220, 30, 30, 255], [128, 128, 128, 255]), [1, 2, 3]);
  assert.ok(r > 200 && g < 60 && b < 60);
  assert.deepEqual(corDaCapa(px([0, 0, 0, 255]), [1, 2, 3]), [1, 2, 3]);
});
