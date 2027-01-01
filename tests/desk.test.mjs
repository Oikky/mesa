import { createRequire } from "node:module";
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
  // com a aba do YouTube ainda aberta, a fila é de quem toca
  const yt = { items: [{ id: "x", title: "Y" }] }, quem = (m) => proximas(yt, sp, null, m)[0].title;
  assert.deepEqual([{ source: "Spotify", title: "A" }, { source: "Edge", title: "Y" }, null].map(quem), ["A", "Y", "Y"]);
});
test("sinal: calado é zero, no máximo enche, -24 dB fica na metade", () => {
  assert.deepEqual([0, .001, 1, 2].map(barraDb), [0, 0, 1, 1]);
  assert.ok(Math.abs(barraDb(10 ** (-24 / 20)) - .5) < 1e-9);
});

import { lugar } from "../web/desk/luz.js";
import { ALL, paletaDaCapa, tonsDaCor } from "../web/desk/fundo.js";

test("luzes: atravessam de ponta a ponta sem pulo e dão a volta fora da vista", () => {
  for (let i = 0; i < 4; i++) {
    let fora = 0;
    for (let f = 0; f < 1; f += .001) {
      const a = lugar(i, f)[0], b = lugar(i, f + .001)[0];
      if (Math.abs(a - b) > 1) { fora++; for (const x of [a, b]) assert.ok(x < ALL.x0 - 32 || x > ALL.x0 + ALL.w + 32); }
    }
    assert.equal(fora, 1);
  }
});
test("cores das luzes: sempre quatro e vivas, saídas da capa quando ela tem cor", () => {
  const viva = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);
  const px = (n, ...c) => Array(n).fill([...c, 255]).flat();
  const duas = paletaDaCapa([...px(300, 20, 20, 22), ...px(60, 60, 110, 160), ...px(20, 150, 40, 40)]);
  assert.equal(duas.length, 4);
  assert.ok(duas[0][2] > duas[0][0] && duas[1][0] > duas[1][2]);  // o azul e depois o vermelho dela
  for (const p of [duas, paletaDaCapa(px(576, 90, 90, 90)), paletaDaCapa([196, 83, 47, 255])]) {
    assert.equal(p.length, 4);
    assert.ok(p.every((c) => viva(c) > 80));
  }
});
test("luzes em tons: a cor da capa mais clara e mais escura, sem trocar de cor", () => {
  const cor = [40, 110, 200], soma = (c) => c.reduce((a, b) => a + b), tons = tonsDaCor(cor);
  assert.deepEqual(tons[1], cor);
  assert.ok(soma(tons[0]) > soma(tons[3]) && soma(tons[3]) > soma(cor) && soma(cor) > soma(tons[2]));
  for (const [r, g, b] of tons) assert.ok(b > g && g > r);
});

import { cada, cobre, fluidez, vive } from "../web/desk/relogio.js";

test("tela coberta: nada anda, e na volta acerta na hora e segue", async () => {
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  let passos = 0, vezes = 0;
  vive(() => ++passos < 40);  // para sozinho: relógio solto não deixaria o teste acabar
  const { setTimeout } = globalThis;
  globalThis.setTimeout = () => 0;
  cada(1000, () => { vezes++; });
  globalThis.setTimeout = setTimeout;
  assert.equal(vezes, 1);
  await espera(200);
  assert.ok(passos >= 3);
  cobre(true);
  const parou = passos;
  vive(() => false);  // chegou coisa nova com a tela coberta: também espera
  await espera(150);
  assert.equal(passos, parou);
  cobre(false);
  assert.equal(vezes, 2);
  await espera(150);
  assert.ok(passos > parou);
});

import { arruma } from "../web/desk/fila-troca.js";
test("fila do Alt+Tab: cabendo fica centrada, sobrando a escolhida vai pro meio, e o disco tem lugar", () => {
  const j = { w: 1600, a: 900 }, duas = arruma([j, j], 0, 1920, 800);
  assert.ok(Math.abs(duas[0].x - (1920 - duas[1].x - duas[1].w)) < 1e-6);
  assert.ok(duas[0].w > duas[1].w * 2);
  const muitas = arruma(Array(9).fill(j), 4, 1920, 800);
  assert.ok(Math.abs(muitas[4].x + muitas[4].w / 2 - 960) < 1e-6);
  assert.ok(arruma(Array(5).fill(j), 1, 1920, 800).every((q) => q.x >= 0 && q.x + q.w <= 1920));
  const vao = (l) => l[1].x - l[0].x - l[0].w;
  assert.ok(vao(arruma([{ ...j, toca: true }, j], 0, 1920, 800)) > vao(duas) + duas[0].a * .3);
  assert.deepEqual(arruma([], 0, 1920, 800), []);
});

import { texto, volta } from "../web/desk/ceu.js";
test("dia e noite: meio-dia no alto do dia, vira no nascer e no pôr, e conta a madrugada", () => {
  const as = (h, m = 0) => volta(new Date(2026, 11, 29, h, m), "06:00", "18:00");
  assert.deepEqual([as(6), as(12), as(18), as(0)].map((x) => x.v), [0, .25, .5, .75]);
  assert.deepEqual([as(5, 59).dia, as(6).dia, as(17, 59).dia, as(18).dia], [false, true, true, false]);
  assert.equal(texto(as(12, 40)), "anoitece em 5 h 20");
  assert.equal(texto(as(2)), "amanhece em 4 h");
  assert.equal(texto(as(12, 55)), "anoitece em 5 h 05");
  assert.equal(texto(as(5, 45)), "amanhece em 15 min");
  assert.equal(volta(new Date(2026, 0, 1, 7), undefined, undefined).dia, true);  // sem o clima: 6 às 18
});

// a cápsula das janelas (fundo/pilula.cjs)
const { desenha, enxerga } = createRequire(import.meta.url)("../fundo/pilula.cjs");

test("cápsula: preta e redonda, o resto invisível mas clicável, e o fechar acende vermelho", () => {
  const w = 138, a = 40, base = { w, a, k: 1, meio: 20, alto: 28, ponta: 18 }, x = [22, 68, 114];
  const de = (v) => desenha({ ...base, botoes: ["min", "max", "fecha"].map((ic, i) => ({ ic, x: x[i], v: v[i] })) });
  const ponto = (px, c, l) => [...px.subarray((l * w + c) * 4, (l * w + c) * 4 + 4)];
  const nada = de([0, 0, 0]);
  assert.deepEqual(ponto(nada, 0, 0), [0, 0, 0, 1]);  // canto: o clique ainda é dela
  assert.equal(ponto(nada, 45, 20)[3], 255);  // miolo tampa o botão do programa
  assert.ok(ponto(nada, 45, 20)[2] < 20);
  const [b, , r] = ponto(de([0, 0, 1]), 114, 10);
  assert.ok(r > 150 && b < 60);
});

test("cápsula: acha os botões de quem desenha os seus, e não inventa onde não tem", () => {
  const w = 200, a = 48, foto = (tracos) => {
    const px = Buffer.alloc(w * a * 4, 30);
    for (const [x, y] of tracos) px.fill(200, (y * w + x) * 4, (y * w + x) * 4 + 4);
    return px;
  };
  const f = (n, g) => Array.from({ length: n }, (_, i) => g(i));
  const traco = f(10, (i) => [106 + i, 16]), quadro = f(10, (i) => [[142 + i, 11], [142 + i, 20], [142, 11 + i], [151, 11 + i]]).flat(), xis = f(10, (i) => [[178 + i, 11 + i], [187 - i, 11 + i]]).flat();
  const outro = f(144, (i) => [60 + (i % 12), 10 + Math.floor(i / 12)]);  // um ícone do programa do lado
  assert.deepEqual(enxerga(foto([...outro, ...traco, ...quadro, ...xis]), w, a, 1), { x: [111, 147, 183], y: 16 });
  assert.equal(enxerga(foto([...outro, ...quadro, ...xis]), w, a, 1), null);
  assert.equal(enxerga(foto([]), w, a, 1), null);
});

import { manete } from "../web/desk/manete.js";
import { posicao, progresso, vitrola } from "../web/desk/meio.js";

test("tempo da música conta de quando a mensagem chegou, mesmo repetida depois", () => {
  const st = { duration: 100, position: 10, playing: true, em: 1000 };
  assert.equal(posicao(st, 6000), 15);
  assert.equal(posicao({ ...st, playing: false }, 6000), 10);
  assert.equal(posicao(st, 1e9), 100);
  assert.equal(posicao({}, 5), 0);
});

test("manete: 'some' com o A apertado solta o botão sem clicar", (t) => {
  const vistos = [], antes = { ...globalThis };
  t.after(() => { for (const k of ["addEventListener", "document", "PointerEvent", "MouseEvent"]) globalThis[k] = antes[k]; });
  const el = {
    isConnected: true, dataset: {}, classList: { add() {}, remove() {} },
    checkVisibility: () => true, closest: () => null, matches: () => true, scrollIntoView() {},
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 10, height: 10 }),
    dispatchEvent: (e) => vistos.push(e.type), click: () => vistos.push("click"),
  };
  globalThis.addEventListener = () => {};
  globalThis.document = { querySelector: () => null, querySelectorAll: () => [el] };
  globalThis.PointerEvent = globalThis.MouseEvent = class { constructor(type) { this.type = type; } };
  const recebe = manete({ alvos: "button" });
  recebe({ b: "entra" });
  recebe({ b: "a", d: true });
  recebe({ b: "some" });
  recebe({ b: "a", d: false });
  assert.deepEqual(vistos, ["pointerdown", "mousedown", "pointerup", "mouseup"]);
});

test("vitrola para fora da página e rearma quando volta", async (t) => {
  const espera = () => new Promise((r) => setTimeout(r, 200));
  const antes = globalThis.matchMedia;
  let giros = 0;
  const selo = { isConnected: true, style: { set rotate(v) { giros++; } } };
  t.after(() => { selo.isConnected = false; globalThis.matchMedia = antes; });  // girando, o teste não acabava
  globalThis.matchMedia = () => ({ matches: false });
  const gira = vitrola(selo);
  gira(true);
  await espera();
  assert.ok(giros > 0);
  selo.isConnected = false;
  await espera();
  const parado = giros;
  await espera();
  assert.equal(giros, parado);
  selo.isConnected = true;
  gira(true);
  await espera();
  assert.ok(giros > parado);
});

test("conta: resolve o que se digita na busca", async () => {
  const { conta, escreve } = await import("../web/desk/conta.js");
  const da = (t) => { const v = conta(t); return v === null ? null : escreve(v); };
  for (const [t, r] of [
    ["12*3", "36"], [" (10 + 5) / 2 ", "7,5"], ["15% de 200", "30"], ["200 + 10%", "220"], ["200 - 10%", "180"], ["200*10%", "20"],
    ["10% + 5%", "0,15"], ["2,5 x 4", "10"], ["2.5 X 4", "10"], ["6×7", "42"], ["9÷2", "4,5"], ["2^10", "1024"], ["2^3^2", "512"],
    ["-2^2", "-4"], ["-3+1", "-2"], ["-(2+3)", "-5"], ["2^-1", "0,5"], ["1.234,56+1", "1235,56"], ["1.234.567+1", "1234568"],
    ["1000*1000", "1000000"], ["0,1+0,2", "0,3"], ["1000000,1-1000000", "0,1"], ["1/3", "0,3333333333"], ["0*-1", "0"],
  ]) assert.equal(da(t), r, t);
});

test("conta: nome, número solto, conta pela metade e divisão por zero não viram resultado", async () => {
  const { conta, escreve } = await import("../web/desk/conta.js");
  for (const t of [
    "", "7-Zip", "3D Viewer", "Half-Life 2", "Windows 11", "x", "2x", "12", "-5", "(5)", "50%", "1,5", "12*", "(2+3", "2+3)", "2 3+1",
    "1,2,3+1", "1.23,4+1", "5 de 10", "1/0", "1/(2-2)", "0^-1", "(-8)^(1/3)", "9^9^9", "1e3+1", "alert(1)", "(".repeat(5000),
  ]) assert.equal(conta(t), null, t.slice(0, 40));
  assert.equal(escreve(-1e-12), "0");
});

// um relógio e um monitor de mentira: o tempo só passa dentro do `passa`
function mundo(t, hz) {
  const nomes = ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "matchMedia"], antes = nomes.map((k) => globalThis[k]);
  const espera = new Map(), quadros = new Map();
  let agora = 1e6, id = 0, pedidos = 0;
  t.mock.method(performance, "now", () => agora);
  t.mock.method(Date, "now", () => agora);
  t.after(() => nomes.forEach((k, i) => { globalThis[k] = antes[i]; }));
  Object.assign(globalThis, {
    setTimeout: (f, ms) => { espera.set(++id, [agora + ms, f]); return id; }, clearTimeout: (i) => espera.delete(i),
    requestAnimationFrame: (f) => { pedidos++; quadros.set(++id, f); return id; }, cancelAnimationFrame: (i) => quadros.delete(i),
    matchMedia: () => ({ matches: false }),
  });
  return {
    pedidos: () => pedidos,
    pendentes: () => espera.size + quadros.size,
    passa(ms) {
      for (const fim = agora + ms; agora < fim;) {
        const n = Math.floor((agora * hz) / 1000);
        agora += .25;
        for (const [i, [quando, f]] of [...espera]) if (quando <= agora) { espera.delete(i); f(); }
        if (Math.floor((agora * hz) / 1000) === n) continue;
        const l = [...quadros.values()];
        quadros.clear();
        for (const f of l) f(agora);
      }
    },
  };
}
const relogioNovo = (nome) => import(`../web/desk/relogio.js?${nome}`);  // outro nome, outra cópia: não mistura com a dos outros testes

test("fluidez leve: passo de 40 ms no mesmo instante em todas as telas, sem pedir quadro ao monitor", async (t) => {
  const r = await relogioNovo("leve"), m = mundo(t, 144), em = [];
  r.vive(() => { em.push(Date.now()); });
  m.passa(1000);
  assert.equal(em.length, 25);
  assert.ok(em.every((x) => x % 40 === 0));
  assert.equal(m.pedidos(), 0);
  for (const q of [undefined, "rapida", "toString"]) assert.equal(r.fluidez(q), "leve");  // servidor de antes não manda: fica leve
});

test("relógios: mudam na virada certa da hora, com ou sem algo se mexendo, e nada com a tela coberta", async (t) => {
  const r = await relogioNovo("cada"), m = mundo(t, 144), em = [];
  m.passa(777);  // a página abriu no meio de um segundo
  r.cada(1000, () => { em.push(Date.now()); });
  m.passa(3000);
  r.vive(() => {});
  m.passa(3000);
  assert.equal(em.length, 7);
  assert.ok(em.slice(1).every((x) => x % 1000 >= 2 && x % 1000 <= 42), em.join());
  r.cobre(true);
  m.passa(3000);
  assert.equal(em.length, 7);
});

test("fluidez suave e máxima: 72 e 144 passos por segundo num monitor de 144 Hz, e o tempo somado fecha", async (t) => {
  const r = await relogioNovo("rapida"), m = mundo(t, 144);
  for (const [modo, certo] of [["suave", 72], ["maxima", 144]]) {
    let n = 0, soma = 0;
    const conta = (dt) => { n++; soma += dt; };
    r.fluidez(modo);
    r.vive(conta);
    m.passa(1000);
    r.larga(conta);
    assert.ok(Math.abs(n - certo) <= 1, `${modo}: ${n}`);
    assert.ok(Math.abs(soma - 1000) < 20, `${modo}: ${soma}`);
    m.passa(50);
    assert.equal(m.pendentes(), 0);  // ninguém andando: nenhum quadro pedido
  }
});

test("trocar a fluidez no meio do movimento não para nem duplica, e a tela coberta para os dois laços", async (t) => {
  const r = await relogioNovo("troca"), m = mundo(t, 144);
  let n = 0, disco = 0, maior = 0;
  r.vive((dt) => { n++; maior = Math.max(maior, dt); });
  r.quadros(() => { disco++; });
  const confere = (passos, discos) => {
    n = disco = 0;
    m.passa(1000);
    assert.ok(Math.abs(n - passos) <= 1 && Math.abs(disco - discos) <= 1, `${r.fluidez()}: ${n} e ${disco}`);
  };
  confere(25, 48);  // no leve o disco grande já seguia o monitor
  for (const q of ["suave", "maxima", "leve", "maxima", "maxima", "suave"]) { r.fluidez(q); m.passa(5); }
  confere(72, 72);
  r.fluidez("maxima");
  confere(144, 144);
  r.fluidez("leve");
  confere(25, 48);
  for (const q of ["leve", "suave", "maxima"]) {
    r.fluidez(q);
    m.passa(100);
    r.cobre(true);
    n = disco = maior = 0;
    r.vive(() => false);  // chegou coisa nova com a tela coberta: também espera
    m.passa(5000);
    assert.deepEqual([n, disco, m.pendentes()], [0, 0, 0], q);
    r.cobre(false);
    m.passa(100);
    assert.ok(n > 0 && disco > 0 && maior <= 40, `${q}: ${maior}`);  // conta da volta: os 5 s não viram um salto
  }
});

test("uma peça com erro sai do relógio e as outras seguem", async (t) => {
  const r = await relogioNovo("erro"), m = mundo(t, 144), erro = t.mock.method(console, "error", () => {});
  for (const q of ["leve", "maxima"]) {
    let n = 0;
    const boa = () => { n++; };
    r.fluidez(q);
    r.vive(() => { throw new Error("quebrou"); });
    r.vive(boa);
    m.passa(400);
    r.larga(boa);
    assert.ok(n >= 9, `${q}: ${n}`);
  }
  assert.equal(erro.mock.callCount(), 2);
});

test("barra da música: no leve muda a largura; nos outros desliza inteira, e parada não pede quadro", (t) => {
  const m = mundo(t, 144), i = { isConnected: true, style: {} }, st = { duration: 100, position: 50, playing: true, em: performance.now() };
  t.after(() => fluidez("leve"));
  const barra = progresso(i, () => st), onde = () => 100 + Number(/^translateX\((.+)%\)$/.exec(i.style.transform)[1]);
  barra();
  assert.deepEqual(i.style, { width: "50%" });
  fluidez("maxima");
  barra();
  assert.ok(Math.abs(onde() - 50) < .02);  // troca de jeito no mesmo lugar
  m.passa(1000);
  assert.equal(i.style.width, "100%");
  assert.ok(Math.abs(onde() - 51) < .2);
  Object.assign(st, { position: 80, playing: false });  // pulou e pausou: vai até lá e para
  m.passa(50);
  assert.ok(onde() > 52 && onde() < 80);
  m.passa(3000);
  assert.ok(Math.abs(onde() - 80) < .02);
  barra();
  m.passa(20);
  assert.equal(m.pendentes(), 0);
  fluidez("leve");
  barra();
  assert.deepEqual(i.style, { width: "80%", transform: "", willChange: "" });
});

test("contagem: quanto falta, a virada na hora exata e o Ano Novo seguinte", async () => {
  const { partes, situacao } = await import("../web/desk/contagem.js");
  const em = (...d) => situacao({ nome: null, quando: null, tem: true }, +new Date(...d)), zero = +new Date(2027, 0, 1);
  assert.deepEqual(em(2026, 11, 31, 23, 59, 45), { fase: "conta", nome: "Ano Novo · 2027", alvo: zero, falta: 15 });
  assert.equal(situacao({}, zero - 1).falta, 1);  // o zero só chega na hora exata
  assert.deepEqual(situacao({}, zero), { fase: "festa", nome: "Feliz 2027!", alvo: zero, falta: 0 });
  assert.equal(em(2027, 0, 1, 0, 59, 59).fase, "festa");
  assert.deepEqual([em(2027, 0, 1, 1).fase, em(2027, 0, 1, 1).nome, em(2027, 0, 1, 1).alvo], ["conta", "Ano Novo · 2028", +new Date(2028, 0, 1)]);
  assert.deepEqual(partes(3725), [["01", "hora"], ["02", "min"], ["05", "seg"]]);
  assert.deepEqual(partes(366 * 86400 + 60), [["366", "dias"], ["00", "horas"], ["01", "min"], ["00", "seg"]]);
  assert.deepEqual(partes(86400)[0], ["01", "dia"]);
  assert.deepEqual(partes(0), [["00", "seg"]]);
});

test("contagem: data escolhida conta, festeja uma hora e depois já foi, sem número negativo", async () => {
  const { situacao } = await import("../web/desk/contagem.js");
  const d = { nome: "Viagem", quando: "2027-02-10T08:30" }, alvo = +new Date(2027, 1, 10, 8, 30);
  assert.deepEqual(situacao(d, alvo - 90_500), { fase: "conta", nome: "Viagem", alvo, falta: 91 });
  assert.deepEqual(situacao(d, alvo + 3599e3), { fase: "festa", nome: "Viagem", alvo, falta: 0 });
  assert.deepEqual(situacao(d, alvo + 3600e3), { fase: "foi", nome: "Viagem", alvo, falta: 0 });
  assert.equal(situacao(d, +new Date(2028, 0, 1)).fase, "foi");  // não vira o Ano Novo
});

test("fogos: abrem no zero, cabem no tempo e nunca passam do teto de faíscas", async () => {
  const { DURA, TETO, acesas, roteiro } = await import("../web/desk/fogos.js");
  for (let s = 0; s < 300; s++) {
    const show = roteiro(s);
    assert.equal(show[0].t, 0);
    for (const b of show) assert.ok(b.t < DURA && b.x > 0 && b.x < 1 && acesas(show, b.t) <= TETO, `show ${s}, ${b.t} s`);
  }
  assert.deepEqual(roteiro(7), roteiro(7));
  assert.notDeepEqual(roteiro(7), roteiro(8));
});

test("notas: duas telas escrevendo juntas, nada some nem dobra", async () => {
  const { aplica, cruza, mudanca } = await import("../web/desk/notas.js");
  const junta = (base, meu, deles) => cruza([mudanca(base, meu)], [mudanca(base, deles)])[1].reduce(aplica, meu);
  assert.equal(junta("um dois", "um e dois", "um dois três"), "um e dois três");
  assert.equal(junta("um dois três", "um três", "UM dois três"), "UM três");
  assert.equal(junta("", "meu", "deles"), "deles\nmeu");  // no mesmo lugar ficam os dois
  assert.equal(junta("lista:", "lista: gelo", "lista: pão"), "lista: pão gelo");
  assert.equal(junta("igual", "igual", "outro"), "outro");
  assert.equal(junta("igual", "meu", "igual"), "meu");
  assert.deepEqual(mudanca("a😀b", "a😁b"), [1, 3, "😁"]);  // nunca corta um emoji
  // sorteado: aplicar as minhas depois das de fora dá no mesmo que as de fora depois das minhas
  let n = 1;
  const r = (max) => (n = (n * 16807) % 2147483647) % max, texto = (max, letras) => Array.from({ length: r(max) }, () => letras[r(letras.length)]).join("");
  const mexe = (t, q) => Array.from({ length: q }, () => { const i = r(t.length + 1), m = [i, i + r(t.length - i + 1), texto(4, "XYZ ")]; t = aplica(t, m); return m; });
  for (let k = 0; k < 5000; k++) {
    const t = texto(14, "abc \n"), ms = mexe(t, 1 + r(4)), fs = mexe(t, 1 + r(4)), [ms2, fs2] = cruza(ms, fs);
    assert.equal([...ms, ...fs2].reduce(aplica, t), [...fs, ...ms2].reduce(aplica, t));
  }
});

test("notas: digitou e apagou antes de salvar, e o que vem depois ainda é salvo", async (t) => {
  const { default: notas } = await import("../web/desk/notas.js"), nomes = ["localStorage", "document", "addEventListener"], antes = nomes.map((k) => Object.getOwnPropertyDescriptor(globalThis, k));
  t.after(() => nomes.forEach((k, i) => { delete globalThis[k]; if (antes[i]) Object.defineProperty(globalThis, k, antes[i]); }));
  Object.assign(globalThis, { localStorage: { getItem: () => null, removeItem() {} }, document: { addEventListener() {} }, addEventListener() {} });
  const m = mundo(t, 60), campo = { value: "", addEventListener(tipo, f) { this[tipo] = f; } }, el = { closest: () => null, querySelector: () => campo };
  let salvo = "";
  const responde = () => el.chega({ texto: salvo, v: `versão de ${salvo}` });  // a versão sai do texto, como no notas.py
  notas.mount(el, { send(d) { salvo = d.texto; setTimeout(responde, 5); } });
  responde();
  for (const texto of ["x", ""]) { campo.value = texto; campo.input(); }
  m.passa(1000);
  campo.value = "oi";
  campo.input();
  m.passa(1000);
  assert.equal(salvo, "oi");
  assert.equal(m.pendentes(), 0);  // e não fica reenviando
});

test("toca-discos: errar treme no lugar e volta até o começo, sem pulo", async () => {
  const { errou } = await import("../web/desk/toca-discos.js");
  assert.equal(errou(120, 0), 120);
  assert.equal(errou(120, 1.25), 0);
  assert.equal(errou(120, 9), 0);
  for (let t = 0, antes = 120; t < 1.3; t += .004) { const a = errou(120, t); assert.ok(Math.abs(a - antes) < 3.2, `pulo de ${antes} pra ${a} em ${t}`); antes = a; }
});

test("toca-discos: o da chegada fica igual ao da tela de bloqueio, em qualquer ponto, e segue sozinho", async (t) => {
  const { tocaDiscos } = await import("../web/desk/toca-discos.js"), m = mundo(t, 144), el = () => ({ style: {}, classList: { add() {}, remove() {} }, animate() {} });
  const disco = () => { const gira = el(), d = tocaDiscos(el(), gira, el()); return { ...d, grau: () => parseFloat(gira.style.transform?.slice(7) ?? 0) }; };
  const bloqueio = disco(), chegada = disco(), passa = () => JSON.parse(JSON.stringify(bloqueio.onde()));
  // cada um desenha no seu quadro (até 15 ms de diferença): girando, isso dá 2 graus
  const iguais = (quando) => assert.ok(Math.abs(bloqueio.grau() - chegada.grau()) < 2.5, `${quando}: ${bloqueio.grau()} e ${chegada.grau()}`);
  for (let n = 1; n <= 4; n++) {
    bloqueio.numeros(n);
    const p = passa();
    m.passa(20);  // o aviso leva um tempo pra chegar
    chegada.segue(p);
    m.passa(500);
    iguais(`${n} números`);
  }
  bloqueio.toca();
  const p = passa();
  m.passa(60);
  chegada.segue(p);
  m.passa(300);
  iguais("pegando embalo");
  const antes = chegada.grau();
  m.passa(2000);
  iguais("tocando");
  assert.ok(chegada.grau() - antes > 200);
});
