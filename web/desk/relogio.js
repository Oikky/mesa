// O relógio de tudo que se mexe nas telas: um só por página, e as três páginas batem no mesmo instante (a conta sai da
// hora do PC). Assim o Windows monta as telas uma vez por passo; cada um no seu ritmo, a placa trabalhava o dobro.
// setTimeout e não requestAnimationFrame: pedir todo quadro do monitor triplicava o processador.
const PASSO = 40;
const vivos = new Set(), cadas = new Set(), vez = new Set();
let timer = 0, antes = 0, coberta = false;

const marca = () => { timer = setTimeout(bate, PASSO - (Date.now() % PASSO)); };
function bate() {
  const agora = performance.now(), dt = Math.min(agora - antes, 100);
  antes = agora;
  for (const m of vivos) if (m(dt, agora) === false) vivos.delete(m);
  for (const f of vez) f();
  vez.clear();
  if (vivos.size) marca(); else timer = 0;
}

/** Chama `m(dt em ms, agora)` a cada passo, até ele devolver false. */
export function vive(m) {
  vivos.add(m);
  if (!timer && !coberta) { antes = performance.now(); marca(); }
}
export const larga = (m) => vivos.delete(m);

/** Chama `f` agora e a cada `ms`. Com algo se mexendo, no próximo passo: sozinho ele gastava um quadro só pra si. */
export function cada(ms, f) {
  cadas.add(f);
  f();
  setInterval(() => { if (timer) vez.add(f); else if (!coberta) f(); }, ms);
}

/** Uma janela tapou a tela inteira: ninguém vê, então nada se mexe (um quadro custa o mesmo, visto ou não). Saiu da
 *  frente: tudo acerta na hora e segue. */
export function cobre(sim) {
  if (sim === coberta) return;
  coberta = sim;
  clearTimeout(timer);
  timer = 0;
  if (sim) return;
  for (const f of cadas) f();
  if (vivos.size) { antes = performance.now(); marca(); }
}

/** Como o `vive`, mas a cada quadro do monitor, sem passar de 60 por segundo: só pra peça grande girando, onde o passo de
 *  40 ms aparece. Custa mais; para sozinha com a tela coberta. */
export function quadros(m) {
  if (rodando.has(m)) return;
  rodando.add(m);
  let antes = performance.now();
  const bate = (agora) => {
    const dt = agora - antes;
    if (dt >= 15) {
      antes = agora;
      if (!coberta && m(Math.min(dt, 100), agora) === false) return rodando.delete(m);
    }
    if (coberta) return setTimeout(() => requestAnimationFrame(bate), 500);
    requestAnimationFrame(bate);
  };
  requestAnimationFrame(bate);
}
const rodando = new Set();
