// O relógio de tudo que se mexe nas telas: um só por página, e as três páginas batem no mesmo instante (a conta sai da
// hora do PC). Assim o Windows monta as telas uma vez por passo; cada um no seu ritmo, a placa trabalhava o dobro.
// setTimeout e não requestAnimationFrame: pedir todo quadro do monitor triplicava o processador.
const PASSO = 40;
const vivos = new Set();
let timer = 0, antes = 0;

const marca = () => { timer = setTimeout(bate, PASSO - (Date.now() % PASSO)); };
function bate() {
  const agora = performance.now(), dt = Math.min(agora - antes, 100);
  antes = agora;
  for (const m of vivos) if (m(dt, agora) === false) vivos.delete(m);
  if (vivos.size) marca(); else timer = 0;
}

/** Chama `m(dt em ms, agora)` a cada passo, até ele devolver false. */
export function vive(m) {
  vivos.add(m);
  if (!timer) { antes = performance.now(); marca(); }
}
export const larga = (m) => vivos.delete(m);
