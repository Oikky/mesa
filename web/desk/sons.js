// Os sons do toca-discos da tela de bloqueio (toca-discos.js), feitos na hora: nenhum arquivo.
let ac = null, saida = null, chiado = null, sono = 0, musica = null;

/** Liga o som e devolve a hora de começar. Calado por 15 s, dorme: contexto aberto segura a placa de som. */
function liga() {
  if (!ac) {
    ac = new AudioContext();
    saida = ac.createGain();
    saida.gain.value = .7;
    saida.connect(ac.createDynamicsCompressor()).connect(ac.destination);
    chiado = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = chiado.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === "suspended") ac.resume().catch(() => {});  // sem placa de som: segue calado
  clearTimeout(sono);
  sono = setTimeout(() => { if (!musica) ac.suspend().catch(() => {}); }, 15000);
  return ac.currentTime + .005;
}
function volume(t, v, sobe, dur, para) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v, t + sobe);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  g.connect(para);
  return g;
}
function nota(f, t, dur, v, { tipo = "sine", sobe = .005, ate = 0, para = saida } = {}) {
  const o = ac.createOscillator();
  o.type = tipo;
  o.frequency.setValueAtTime(f, t);
  if (ate) o.frequency.exponentialRampToValueAtTime(ate, t + dur);
  o.connect(volume(t, v, sobe, dur, para));
  o.start(t);
  o.stop(t + dur + .02);
}
function ruido(t, dur, v, de, ate, { q = 1, tipo = "bandpass", sobe = .004, para = saida } = {}) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter();
  s.buffer = chiado;
  s.loop = true;
  f.type = tipo;
  f.Q.value = q;
  f.frequency.setValueAtTime(de, t);
  f.frequency.exponentialRampToValueAtTime(ate, t + dur);
  s.connect(f).connect(volume(t, v, sobe, dur, para));
  s.start(t, Math.random());
  s.stop(t + dur + .02);
}
const hz = (m) => 440 * 2 ** ((m - 69) / 12);  // da nota MIDI

export const sons = {
  tecla() { const t = liga(); ruido(t, .09, .35, 900, 2400, { q: 1.5 }); nota(150, t, .06, .3, { sobe: .002, ate: 90 }); },
  /** A agulha arranhando, e o disco voltando. */
  erro() {
    const t = liga();
    for (let i = 0; i < 6; i++) ruido(t + i * .075, .075, .55 * (1 - i * .11), i % 2 ? 2800 : 700, i % 2 ? 600 : 3200, { q: 2.5 });
    nota(92, t, .4, .4, { tipo: "triangle", ate: 60 });
    ruido(t + .5, .75, .3, 3000, 350, { q: 3, sobe: .25 });
  },
  /** A agulha pousando. */
  certo() { const t = liga(); nota(70, t, .12, .7, { sobe: .002, ate: 40 }); ruido(t, .05, .5, 2500, 1200); ruido(t + .05, .9, .14, 300, 2600, { q: 1.2, sobe: .5 }); },
  sai() {
    const t = liga();
    ruido(t, .9, .2, 300, 3200, { sobe: .55 });
    [60, 64, 67, 71, 76].forEach((m, i) => nota(hz(m), t + .75 + i * .03, 1.8, .1, { sobe: .006 }));
  },
};

const ACORDES = [[57, 60, 64, 67, 71], [62, 65, 69, 72, 76], [55, 59, 62, 65, 69], [60, 64, 67, 71, 74]], COLCHEIA = 30 / 78;  // 78 batidas por minuto
function compasso(i, t, para) {
  const ac1 = ACORDES[(i >> 3) % 4], p = i % 8;
  if (p === 0 || p === 5) for (const [k, m] of ac1.slice(1).entries()) {
    nota(hz(m), t + k * .014, p ? .7 : 1.5, .085, { sobe: .012, para });
    nota(hz(m) * 2, t + k * .014, .35, .02, { tipo: "triangle", para });
  }
  if (p === 0 || p === 3) nota(hz(ac1[0] - 12), t, .55, .3, { tipo: "triangle", sobe: .01, para });
  if (p === 0 || p === 5) nota(105, t, .16, .5, { sobe: .002, ate: 42, para });
  if (p === 2 || p === 6) ruido(t, .13, .2, 1800, 1300, { q: .8, sobe: .002, para });
  ruido(t + (p % 2 ? .04 : 0), .035, .07, 8000, 7000, { tipo: "highpass", sobe: .002, para });
  for (let k = 0; k < 3; k++) ruido(t + Math.random() * .36, .006, .1 * Math.random() + .001, 4200, 3000, { sobe: .001, para });  // os estalos do vinil
}
/** A musiquinha, em volta até o `paraMusica`. */
export function tocaMusica() {
  if (musica) return;
  let i = 0, prox = liga() + .35;
  const g = ac.createGain();
  g.connect(saida);
  const marca = () => { while (prox < ac.currentTime + .25) { compasso(i++, prox, g); prox += COLCHEIA; } };
  marca();
  musica = { g, id: setInterval(marca, 60) };
}
export function paraMusica() {
  if (!musica) return;
  clearInterval(musica.id);
  musica.g.gain.setTargetAtTime(0, ac.currentTime, .28);
  musica = null;
}
