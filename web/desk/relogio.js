// O relógio de tudo que se mexe nas telas: um só por página. No modo "leve" (o padrão) é um passo de 40 ms, e as três páginas
// batem no mesmo instante (a conta sai da hora do PC): assim o Windows monta as telas uma vez por passo; cada um no seu
// ritmo, a placa trabalhava o dobro. setTimeout e não requestAnimationFrame: pedir todo quadro do monitor triplicava o
// processador. Quem prefere pagar por isso escolhe "suave" ou "maxima" no botão direito do fundo: aí ele segue o monitor.
const PASSO = 40;
// o mínimo, em ms, entre dois quadros do monitor (no "leve", só o disco grande anda neles). 12,5 dá 72 por segundo num de 144 Hz
const CORTE = { leve: 15, suave: 12.5, maxima: 0 };
const vivos = new Set(), grandes = new Set(), cadas = new Set(), vez = new Set();
let modo = "leve", coberta = false;
let timer = 0, antes = 0;    // o passo de 40 ms
let quadro = 0, visto = 0;   // o do monitor

// quem dá erro sai da roda sozinho: solto, o erro parava o laço, e a tela inteira ficava congelada até recarregar
const tenta = (f, dt, agora) => { try { return f(dt, agora); } catch (e) { console.error(e); return false; } };
const roda = (quem, dt, agora) => { for (const m of quem) if (tenta(m, dt, agora) === false) quem.delete(m); };
const extras = () => { for (const f of vez) tenta(f); vez.clear(); };

const marca = () => { timer = setTimeout(bate, PASSO - (Date.now() % PASSO)); };
function bate() {
  const agora = performance.now(), dt = Math.min(agora - antes, 100);
  antes = agora;
  roda(vivos, dt, agora);
  extras();
  if (vivos.size) marca(); else timer = 0;
}

const pede = () => { quadro = requestAnimationFrame(bateQuadro); };
const temQuadro = () => grandes.size || (modo !== "leve" && (vivos.size || vez.size));
function bateQuadro(agora) {
  const passou = agora - visto, dt = Math.min(passou, 100);
  if (passou >= CORTE[modo]) {
    visto = agora;
    roda(grandes, dt, agora);
    if (modo !== "leve") { roda(vivos, dt, agora); extras(); }
  }
  if (temQuadro()) pede(); else quadro = 0;
}

// liga o laço que falta, contando o tempo a partir de agora (sem salto); o que já anda não é pedido de novo
function arma() {
  if (coberta) return;
  if (modo === "leve" && vivos.size && !timer) { antes = performance.now(); marca(); }
  if (temQuadro() && !quadro) { visto = performance.now(); pede(); }
}
function desarma() {
  clearTimeout(timer);
  if (quadro) cancelAnimationFrame(quadro);
  timer = quadro = 0;
}

/** Chama `m(dt em ms, agora)` a cada passo, até ele devolver false. A conta é sempre por `dt`: o passo muda com o modo. */
export function vive(m) { vivos.add(m); arma(); }
export const larga = (m) => vivos.delete(m);

/** Como o `vive`, mas nos quadros do monitor até no "leve" (lá, sem passar de 60 por segundo): só pra peça grande girando,
 *  onde o passo de 40 ms aparece. Custa mais. */
export function quadros(m) { grandes.add(m); arma(); }

/** Um passo de `x` rumo ao `alvo`, contado por tempo: o mesmo ritmo com qualquer passo. `folga`: perto assim, já chegou. */
export const segue = (x, alvo, dt, tau, folga = 0) => (Math.abs(alvo - x) < folga ? alvo : x + (alvo - x) * (1 - Math.exp(-dt / tau)));

/** Troca o modo ("leve", "suave" ou "maxima") e devolve o que está valendo; sem dizer qual, só devolve. */
export function fluidez(q = modo) {
  if (q !== modo && Object.hasOwn(CORTE, q)) {
    desarma();
    modo = q;
    extras();
    arma();
  }
  return modo;
}

/** Chama `f` agora e a cada `ms`, na virada da hora do PC: os relógios das telas mudam juntos, e o dia à meia-noite em ponto.
 *  Com algo se mexendo, no próximo passo: sozinho ele gastava um quadro só pra si. */
export function cada(ms, f) {
  const espera = () => setTimeout(() => {
    espera();  // antes do `f`: um erro nele não para o relógio
    if (modo === "leve" ? timer : quadro) vez.add(f); else if (!coberta) f();
  }, ms - Date.now() % ms + 2);  // + 2: nunca um tantinho antes da virada
  cadas.add(f);
  f();
  espera();
}

/** Uma janela tapou a tela inteira: ninguém vê, então nada se mexe (um quadro custa o mesmo, visto ou não). Saiu da
 *  frente: tudo acerta na hora e segue. */
export function cobre(sim) {
  if (sim === coberta) return;
  coberta = sim;
  desarma();
  if (sim) return;
  for (const f of cadas) f();
  arma();
}
