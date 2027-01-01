// O disco da tela de bloqueio responde ao PIN: cada número empurra, errar arranha e volta tudo, acertar põe pra tocar.
// É ângulo e velocidade de verdade: qualquer coisa pode ser interrompida no meio, de onde o disco está.
import { quadros } from "./relogio.js";

const EMPURRA = 30, TOCANDO = 130, EMBALO = 550;  // graus por número; graus por segundo com a agulha no disco; e os ms pra chegar lá
const TREME = .5, VOLTA = .75;      // o erro, em segundos
const vaivem = (p) => (p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2);

/** Onde o disco está `t` segundos depois do erro, saindo de `de` graus: treme no lugar e volta até 0. */
export function errou(de, t, forca = 1) {
  if (t < TREME) return de + 11 * forca * Math.sin(t * 2 * Math.PI * 6.7) * Math.exp(-3.4 * t);
  return de * (1 - vaivem(Math.min(1, (t - TREME) / VOLTA)));
}

/** Tocando: ângulo e velocidade `ms` depois de estar em `a` graus a `v` por segundo. Só depende da hora: a tela de bloqueio e a
 *  chegada são dois programas, e mostram o mesmo disco sem conversar a cada quadro. */
export function tocando({ a, v }, ms, alvo = TOCANDO) {
  const falta = Math.exp(-ms / EMBALO);
  return [a + (alvo * ms + (v - alvo) * EMBALO * (1 - falta)) / 1000, alvo + (v - alvo) * falta];
}

export function tocaDiscos(disco, gira, risco) {
  const forca = matchMedia("(prefers-reduced-motion: reduce)").matches ? .15 : 1;
  let a = 0, v = 0, alvo = 0, toca = null, erro = null, x = 0;
  const passo = (dt, agora) => {
    const s = dt / 1000;
    x = 0;
    if (erro) {
      erro.t += s;
      a = errou(erro.de, erro.t, forca);
      if (erro.t < TREME) x = .7 * forca * Math.sin(erro.t * 2 * Math.PI * 17) * Math.exp(-3.4 * erro.t);
      if (erro.t >= TREME + VOLTA) { erro = null; a = v = 0; disco.classList.remove("nega"); }
    } else if (toca) [a, v] = tocando(toca, agora - toca.t, TOCANDO * forca);
    else for (let i = 0; i < 4; i++) { v += ((alvo - a) * 150 - v * 19) * s / 4; a += v * s / 4; }  // mola
    gira.style.transform = `rotate(${a.toFixed(3)}deg)`;
    disco.style.transform = x ? `translateX(${x.toFixed(3)}vh)` : "";
    return Boolean(erro || toca) || Math.abs(alvo - a) > .02 || Math.abs(v) > .05;
  };
  const vai = () => quadros(passo);
  const larga = () => { erro = toca = null; disco.classList.remove("nega"); };
  return {
    /** O campo tem `n` números. */
    numeros(n) {
      if (n === 0 && erro) return;  // errou, e o Windows já limpou o campo: o disco volta no tempo dele
      if (erro || toca) { larga(); a %= 360; }
      alvo = n * EMPURRA;
      vai();
    },
    /** O Windows está conferindo, ou deu certo: pega embalo. */
    toca() { if (!toca) { larga(); toca = { a, v, t: performance.now() }; vai(); } },
    /** Onde ele está e quando, na hora do PC: com isto no `segue`, o da outra página continua daqui. */
    onde: () => (toca ? { a: toca.a, v: toca.v, t: Date.now() - (performance.now() - toca.t), toca: true } : { a, v, t: Date.now(), alvo }),
    segue(de) {
      larga();
      ({ a, v } = de);
      const ha = Date.now() - de.t;
      if (de.toca) toca = { a, v, t: performance.now() - ha };
      else {
        alvo = de.alvo;
        for (let ms = Math.min(ha, 1000); ms > 0; ms -= 10) passo(Math.min(ms, 10));
      }
      vai();
    },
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
