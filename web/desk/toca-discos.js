// O disco da tela de bloqueio responde ao PIN: cada número empurra, errar arranha e volta tudo, acertar põe pra tocar.
// É ângulo e velocidade de verdade: qualquer coisa pode ser interrompida no meio, de onde o disco está.
import { quadros, segue } from "./relogio.js";

const EMPURRA = 30, TOCANDO = 130;  // graus por número; graus por segundo com a agulha no disco
const TREME = .5, VOLTA = .75;      // o erro, em segundos
const vaivem = (p) => (p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2);

/** Onde o disco está `t` segundos depois do erro, saindo de `de` graus: treme no lugar e volta até 0. */
export function errou(de, t, forca = 1) {
  if (t < TREME) return de + 11 * forca * Math.sin(t * 2 * Math.PI * 6.7) * Math.exp(-3.4 * t);
  return de * (1 - vaivem(Math.min(1, (t - TREME) / VOLTA)));
}

export function tocaDiscos(disco, gira, risco) {
  const forca = matchMedia("(prefers-reduced-motion: reduce)").matches ? .15 : 1;
  let a = 0, v = 0, alvo = 0, giro = 0, erro = null, x = 0, anda = false;
  const passo = (dt) => {
    const s = dt / 1000;
    x = 0;
    if (erro) {
      erro.t += s;
      a = errou(erro.de, erro.t, forca);
      if (erro.t < TREME) x = .7 * forca * Math.sin(erro.t * 2 * Math.PI * 17) * Math.exp(-3.4 * erro.t);
      if (erro.t >= TREME + VOLTA) { erro = null; a = v = 0; disco.classList.remove("nega"); }
    } else if (giro) { v = segue(v, giro * forca, dt, 550); a += v * s; }
    else for (let i = 0; i < 4; i++) { v += ((alvo - a) * 150 - v * 19) * s / 4; a += v * s / 4; }  // mola
    gira.style.transform = `rotate(${a.toFixed(3)}deg)`;
    disco.style.transform = x ? `translateX(${x.toFixed(3)}vh)` : "";
    anda = Boolean(erro || giro) || Math.abs(alvo - a) > .02 || Math.abs(v) > .05;
    return anda;
  };
  const vai = () => { if (!anda) { anda = true; quadros(passo); } };
  const larga = () => { erro = null; giro = 0; disco.classList.remove("nega"); };
  return {
    /** O campo tem `n` números. */
    numeros(n) {
      if (n === 0 && erro) return;  // errou, e o Windows já limpou o campo: o disco volta no tempo dele
      if (erro || giro) { larga(); a %= 360; }
      alvo = n * EMPURRA;
      vai();
    },
    /** O Windows está conferindo, ou deu certo: pega embalo. */
    toca() { larga(); giro = TOCANDO; vai(); },
    erro() {
      larga();
      erro = { de: a % 360, t: 0 };
      alvo = v = 0;
      disco.classList.add("nega");
      risco.animate([{ opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: .2, offset: .3 }, { opacity: .8, offset: .42 }, { opacity: 0 }], 900);
      vai();
    },
  };
}
