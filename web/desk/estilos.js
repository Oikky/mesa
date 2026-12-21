// Rascunhos da tela do meio, mistura do 2A com o 2B (?estilo=3a|3b|3c), só pra olhar.
// Sai junto com estilos.css e jogos-previa/ quando o dono escolher.
import { corDaCapa } from "./fundo.js";
import { h } from "./ui.js";

const box = (list) => list.map(([id, x, y, w, h]) => ({ id, x, y, w, h }));
const APPS = ["p1", "p2", "pwa", "p8", "p6", "p7", "p9"];
const coluna = (x, y) => APPS.map((p, i) => [`app:${p}`, x, y + i * 2, 2, 2]);

export const LAYOUTS = {
  "3a": { meio: box([["calendario", 21, 3, 6, 6], ["relogio", 21, 9, 6, 6], ["cartao", 27, 3, 6, 9], ["baterias", 27, 12, 6, 3], ...coluna(0, 1)]) },
  "3b": { meio: box([["cartao", 25, 0, 8, 11], ["calendario", 27, 11, 6, 6], ...coluna(0, 1)]) },
  "3c": { meio: box([["cartao", 12, 11, 14, 6], ["calendario", 27, 1, 6, 6], ["relogio", 27, 7, 6, 6], ["baterias", 27, 13, 6, 3], ...coluna(0, 1)]) },
};

export function vestir(estilo, tela, grade) {
  document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "/desk/estilos.css" }));
  if (tela !== "meio") return;

  const relogio = h("div", "relogiao");
  const hora = h("b"), dia = h("span");
  relogio.append(hora, dia);
  document.body.append(relogio);
  const tick = () => {
    const d = new Date();
    hora.textContent = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    dia.textContent = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  };
  tick();
  setInterval(tick, 1000);

  jogos();

  girar(grade);
}

// o selo do vinil gira enquanto toca; ao pausar perde velocidade até parar. Só o selo (o disco é
// liso) e em 30 passos por segundo, pra pesar pouco na placa de vídeo
function girar(grade) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let giro = null, alvo = 0, quadro = 0;
  const rampa = () => {
    cancelAnimationFrame(quadro);
    const de = giro.playbackRate, t0 = performance.now();
    if (alvo) giro.play();
    const passo = (agora) => {
      const p = Math.min(1, Math.max(0, (agora - t0) / 1400));
      giro.playbackRate = de + (alvo - de) * p * (2 - p);
      if (p < 1) quadro = requestAnimationFrame(passo);
      else if (!alvo) giro.pause();
    };
    quadro = requestAnimationFrame(passo);
  };
  new MutationObserver(() => {
    const cartao = grade.querySelector(".w-cartao"), selo = cartao?.querySelector(".vinyl i");
    const novo = cartao?.classList.contains("playing") ? 1 : 0;
    if (!selo || novo === alvo) return;
    alvo = novo;
    if (!giro) {
      giro = selo.animate({ rotate: ["0deg", "360deg"] }, { duration: 1800, iterations: Infinity, easing: "steps(54)" });
      giro.pause();
      giro.playbackRate = 0;
    }
    rampa();
  }).observe(grade, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
}

// prateleira de jogos guardada no canto: sobe com o mouse (ou o foco) e pega a cor da capa apontada
async function jogos() {
  const lista = await (await fetch("/desk/jogos-previa/jogos.json")).json();
  const canto = h("div", "jogos");
  const fila = h("div", "capas"), nome = h("span", "nome"), pe = h("div", "pe");
  pe.append(nome, h("span", "jogar", "Jogar ▷"));
  canto.append(fila, pe);
  const escolhe = (botao, jogo) => {
    fila.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === botao));
    canto.classList.add("acesa");
    nome.textContent = jogo.horas ? `${jogo.nome} · ${jogo.horas} h` : jogo.nome;
    const img = botao.firstChild;
    if (!img.naturalWidth) return;
    const c = document.createElement("canvas");
    c.width = c.height = 24;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, 24, 24);
    canto.style.setProperty("--jogo", corDaCapa(g.getImageData(0, 0, 24, 24).data, [200, 200, 200]).join(" "));
  };
  for (const jogo of lista) {
    const botao = h("button"), img = new Image();
    img.src = `/desk/jogos-previa/${jogo.capa}.jpg`;
    img.alt = jogo.nome;
    img.draggable = false;
    botao.append(img);
    botao.addEventListener("pointerenter", () => escolhe(botao, jogo));
    botao.addEventListener("focus", () => escolhe(botao, jogo));
    fila.append(botao);
  }
  canto.addEventListener("pointerleave", () => {
    canto.classList.remove("acesa");
    fila.querySelectorAll("button").forEach((b) => b.classList.remove("on"));
    nome.textContent = "";
  });
  document.body.append(canto);
}
