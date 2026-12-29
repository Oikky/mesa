import { test } from "node:test";
import assert from "node:assert/strict";
import { fits, snap } from "../web/desk/grid.js";
import { vizinho } from "../web/desk/manete.js";

test("manete: anda pro alinhado mais perto e para na borda", () => {
  const r = (x, y) => ({ x, y, width: 10, height: 10 }), de = r(0, 0);
  const l = [r(20, 0), r(30, 40), r(0, 60), r(40, 0)];
  assert.equal(vizinho(de, l, "dir"), 0);
  assert.equal(vizinho(de, l, "baixo"), 2);
  assert.equal(vizinho(de, l, "esq"), -1);
  // tecla larga da linha de baixo, com o centro mais perto, não rouba o passo pro lado
  assert.equal(vizinho({ x: 60, y: 0, width: 50, height: 40 }, [{ x: 0, y: 0, width: 50, height: 40 }, { x: 20, y: 46, width: 70, height: 40 }], "esq"), 0);
});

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

import { mixerList } from "../web/desk/som.js";

test("mixer: master primeiro, abas depois do navegador, escondido e ordem do cfg", () => {
  const mix = { master: { id: "master", name: "Alto-falantes" }, channels: [{ id: "a.exe", name: "A" }, { id: "msedge.exe", name: "Edge" }, { id: "z.exe", name: "Z" }] };
  const tabs = { browser: "msedge.exe", tabs: [{ id: "tab:1", host: "youtube.com", title: "v" }] };
  const ids = (cfg) => mixerList(mix, tabs, cfg).map((c) => c.id);
  assert.deepEqual(ids({}), ["master", "a.exe", "msedge.exe", "tab:1", "z.exe"]);
  // o Main aparece mesmo escondido no tablet: aqui é o único lugar dele
  assert.deepEqual(ids({ master: { hidden: true }, "a.exe": { hidden: true }, "site:youtube.com": { hidden: true } }), ["master", "msedge.exe", "z.exe"]);
  assert.deepEqual(ids({ _order: { keys: ["z.exe", "a.exe"] } }), ["z.exe", "a.exe", "master", "msedge.exe", "tab:1"]);
  assert.equal(mixerList(mix, tabs, { "a.exe": { name: "Jogo" } })[1].label, "Jogo");
  assert.deepEqual(mixerList(null, null, {}), []);
});

import { nearest } from "../web/desk/grid.js";

test("soltar em cima de outro cai no lugar livre mais perto, como no tablet", () => {
  assert.deepEqual(nearest([a], { id: "b", x: 1, y: 0, w: 2, h: 2 }, 10, 6), { id: "b", x: 1, y: 2, w: 2, h: 2 });
  assert.deepEqual(nearest([a], { id: "b", x: 20, y: 20, w: 2, h: 2 }, 10, 6), { id: "b", x: 8, y: 4, w: 2, h: 2 });
  assert.equal(nearest([a], { id: "b", x: 0, y: 0, w: 11, h: 2 }, 10, 6), null);
});

import { barraDb, emDb, proximas, textoDb } from "../web/desk/som.js";

test("mixer: quem não toca nada não ganha fader, o Main sempre", () => {
  const mix = { master: { id: "master", name: "M", som: false }, channels: [{ id: "python.exe", name: "Python", som: false }, { id: "a.exe", name: "A", som: true }] };
  assert.deepEqual(mixerList(mix, null, {}).map((c) => c.id), ["master", "a.exe"]);
});
test("equalizador: posição do fader em dB e o texto dela", () => {
  assert.deepEqual([0, .5, 1, .646].map((v) => emDb(v, 12)), [-12, 0, 12, 3.5]);
  assert.deepEqual([-12, 0, 3.5].map(textoDb), ["−12", "0", "+3,5"]);
});
test("fila: a do YouTube ganha; a do Spotify pula contando a partir de 1", () => {
  const saiu = [], sp = { queue: [null, { title: "A" }, { title: "B" }] };
  proximas(null, sp, (m) => saiu.push(m))[1].play();
  proximas({ items: [{ id: "x", title: "Y" }] }, sp, (m) => saiu.push(m))[0].play();
  assert.deepEqual(saiu, [{ t: "spskip", n: 2 }, { t: "ytplay", id: "x" }]);
  assert.deepEqual(proximas(null, null, null), []);
});
test("sinal: calado é zero, no máximo enche, -24 dB fica na metade", () => {
  assert.deepEqual([0, .001, 1, 2].map(barraDb), [0, 0, 1, 1]);
  assert.ok(Math.abs(barraDb(10 ** (-24 / 20)) - .5) < 1e-9);
});
