// Luzes desfocadas passando por trás de tudo, de uma tela pra outra: as três mostram o mesmo desenho em cm, na
// posição que o servidor conta (server/luz.py). Só transform e opacity, no relógio dos medidores (um quadro só pros
// dois), e a tela coberta por uma janela para: mexer o fundo o tempo todo já pesou no mouse.
import { ALL, SCREENS, paletaDaCapa, tonsDaCor, toScreen } from "./fundo.js";
import { fluidez, segue, vive } from "./relogio.js";

// sentido, de onde sai (volta), altura, tamanho em cm, quanto balança e o brilho
const LUZES = [[1, 0, .24, 27, .16, .8], [-1, .3, .62, 33, .12, .68], [1, .52, .74, 23, .14, .66], [-1, .82, .12, 25, .1, .72]];
const VAO = .2;  // some e aparece fora da vista, além das pontas

/** Centro da luz `i` em cm, no desenho das três telas, com `f` voltas dadas. `em`: onde escrever, pra não criar uma lista por quadro. */
export function lugar(i, f, em = []) {
  const [lado, sai, y, , balanca] = LUZES[i], volta = (((lado * f + sai) % 1) + 1) % 1;
  em[0] = ALL.x0 + ALL.w * (volta * (1 + 2 * VAO) - VAO);
  em[1] = ALL.y0 + ALL.h * (y + balanca * Math.sin(2 * Math.PI * (f * 1.7 + sai)));
  return em;
}

/** Grão parado por cima do fundo: nas telas de 8 bits o degradê escuro virava faixas, e uns 2 tons de ruído somem com elas.
 *  É o fundo da própria grade: numa camada só dele, do tamanho da tela, pesava na placa e na memória. */
function grao(el) {
  const n = 256, c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d", { willReadFrequently: true }), img = g.createImageData(n, n);
  for (let i = 0; i < img.data.length; i += 4) {
    const r = Math.random() + Math.random() - 1;  // triangular: some sem parecer chuvisco
    img.data.fill(r > 0 ? 255 : 0, i, i + 3);
    img.data[i + 3] = Math.round(Math.abs(r) * (r > 0 ? 3.4 : 9) + Math.random() * .5);
  }
  g.putImageData(img, 0, 0);
  el.style.backgroundImage = `url(${c.toDataURL()})`;
  // um grão por ponto de verdade da tela, com qualquer escala do Windows
  el.style.backgroundSize = `${n / devicePixelRatio}px`;
}

export function luzes(tela) {
  const caixa = document.createElement("div");
  caixa.className = "luzes";
  const els = LUZES.map(() => { const c = document.createElement("canvas"); c.width = c.height = 128; caixa.append(c); return c; });
  document.getElementById("fundo").after(caixa);
  grao(document.getElementById("grade"));
  let f = 0, v = 0, alvo = 0, pulso = 0, veio = 0, parada = true, pinta = null, ppc = 1, troca = 0;
  let erro = 0, rumo = 0, posta = 0;  // só nos modos lisos: o que falta acertar da posição, o pulso a caminho e quando pintou
  let larg = 0, alt = 0, ox = 0, oy = 0;
  const cm = [0, 0];

  // uma cor por luz: no modo "tons", claros e escuros da cor da capa (a do resto das telas); no "cores", os tons vivos dela
  let modo = "tons", daCapa = null, vivas = null;
  const cor = (c, paleta) => {
    daCapa = c;
    if (paleta) localStorage.setItem("luzes", JSON.stringify(vivas = paleta));  // a música parou: ficam as que estão
    mostra();
  };
  function mostra() {
    if (!daCapa) return;
    const paleta = modo === "tons" ? tonsDaCor(daCapa) : vivas || paletaDaCapa([...daCapa, 255]), novo = paleta.join(";");
    clearTimeout(troca);  // voltou pra cor de antes no meio da troca: a que ia entrar não entra
    if (pinta === novo) { caixa.style.opacity = 1; return; }
    const desenha = () => {
      pinta = novo;
      els.forEach((el, n) => {
        const c = paleta[n % paleta.length], g = el.getContext("2d"), d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        // miolo mais claro que a beirada, como luz de verdade; e cai como um desfoque, sem borda
        for (let i = 0; i <= 16; i++) {
          const q = i / 16, claro = (Math.max(...c) > 130 ? .22 : 0) * (1 - q) ** 3;  // luz escura não ganha miolo
          d.addColorStop(q, `rgba(${c.map((x) => Math.round(x + (255 - x) * claro)).join()},${((Math.cos(q * Math.PI) + 1) / 2) ** 1.7})`);
        }
        g.clearRect(0, 0, 128, 128);
        g.fillStyle = d;
        g.fillRect(0, 0, 128, 128);
      });
      caixa.style.opacity = 1;
    };
    if (!pinta) return desenha();
    caixa.style.opacity = 0;  // música nova: apaga, troca a cor e acende
    troca = setTimeout(desenha, 700);
  }

  function poe() {
    const casas = fluidez() === "leve" ? 1 : 2;  // de quadro em quadro ela anda um décimo de ponto: arredondar nele fazia degrau
    els.forEach((el, i) => {
      const [, sai, , r, , a] = LUZES[i];
      lugar(i, f, cm);
      const x = ox + cm[0] * ppc, y = oy + cm[1] * ppc;
      // respira e muda de forma devagar, cada uma no seu tempo; no grave incha e acende
      const t = 2 * Math.PI * (Date.now() / 1000 / (11 + 3 * i) + sai), forma = .2 * Math.sin(t), ar = .5 + .5 * Math.sin(t * 1.6 + i);
      const k = r * ppc * (.92 + .1 * ar + .2 * pulso), kx = k * (1 + forma), ky = k * (1 - forma);
      const fora = x + kx < 0 || x - kx > larg || y + ky < 0 || y - ky > alt;
      if (el.fora !== fora) el.style.visibility = fora ? "hidden" : "";
      el.fora = fora;
      if (fora) return;
      el.style.transform = `translate3d(${(x - kx).toFixed(casas)}px, ${(y - ky).toFixed(casas)}px, 0) scale(${(kx / 64).toFixed(casas + 2)}, ${(ky / 64).toFixed(casas + 2)})`;
      el.style.opacity = Math.min(1, a * (.62 + .2 * ar + .45 * pulso)).toFixed(3);
    });
  }

  const passo = (dt, agora) => {
    if (parada) return false;
    f += (v * dt) / 1000;
    if (agora - veio > 1500) alvo = 0;
    if (fluidez() === "leve") pulso = segue(pulso, alvo, dt, alvo > pulso ? 70 : 380);
    else {
      // o servidor avisa 10x por segundo: entre um aviso e outro a posição se acerta no caminho, e o pulso passa por dois
      // filtros, senão a cada aviso ele mudava de velocidade de repente (dava pra ver o tranco)
      const falta = segue(erro, 0, dt, 615);
      f += erro - falta;
      erro = falta;
      rumo = segue(rumo, alvo, dt, 35);
      pulso = segue(pulso, rumo, dt, rumo > pulso ? 45 : 365);
      // sem batida elas mudam menos de um tom a cada dois quadros: 72 por segundo sobra, e a placa descansa
      if (pulso < .01 && agora - posta < 12.5) return true;
    }
    posta = agora;
    poe();
    return true;
  };

  try { vivas = JSON.parse(localStorage.getItem("luzes")); } catch { /* primeira vez */ }

  return {
    cor,
    modo(m) { modo = m; mostra(); },
    qual: () => modo,
    resize() {
      larg = innerWidth; alt = innerHeight;  // guardados: o passo não pergunta nada à página
      ppc = larg / SCREENS[tela].w;
      [ox, oy] = toScreen(tela, 0, 0, ppc);
      poe();
    },
    /** `d`: { f, v, p } do servidor, ou { para: 1 } quando uma janela cobre a tela. */
    chegou(d) {
      if (d.para) { parada = true; return; }
      erro = d.f - f;
      // pouca diferença: acerta aos poucos (sem pulo); muita (acabou de abrir ou ficou coberta): vai direto
      if (parada || Math.abs(erro) > .05) { f = d.f; erro = 0; } else if (fluidez() === "leve") f += erro * .15;
      v = d.v; alvo = d.p; veio = performance.now();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return poe();
      if (parada) { parada = false; vive(passo); }
    },
  };
}
