// Teclado na tela, pra escrever com a manete no programa que está na frente. Mora na janela da barra, que nunca
// pega o foco; quem digita é o servidor (janelas.digita). O destaque que anda pelas teclas é o do manete.js.
import { h } from "./ui.js";

// 11 colunas em todas: andar pra cima e pra baixo não sai do lugar
const LETRAS = ["1234567890?", "qwertyuiop-", "asdfghjklç'", "zxcvbnm,.!:", "áàâãéêíóôõú"];
const SINAIS = ["1234567890?", "@#$%&*()_+-", "/\\|:;\"'=<>,", "[]{}~^`°ºª.", "€£§¹²³¼½¿¡•"];
const PE = [["maiuscula", "Maiúscula  LB"], ["sinais", "#+=  RB"], ["espaco", "Espaço  X"], ["esq", "←"], ["dir", "→"], ["apaga", "Apagar  B"], ["enter", "Enter  ☰"], ["fecha", "Fechar  Y"]];

export function teclado(send) {
  const el = h("div", "teclado");
  let maiuscula = false, sinais = false, apagando = 0;
  el.hidden = true;
  const linhas = LETRAS.map((l, i) => {
    const linha = h("div");
    linha.append(...[...l].map((c, n) => {
      const b = h("button");
      b.dataset.l = i;
      b.dataset.n = n;
      if (c === "g") b.dataset.inicio = "";
      return b;
    }));
    return linha;
  });
  const pe = h("div", "pe");
  pe.append(...PE.map(([f, nome]) => { const b = h("button", "", nome); b.dataset.f = f; return b; }));
  el.append(...linhas, pe);
  document.body.append(el);

  const letra = (b) => { const c = [...(sinais ? SINAIS : LETRAS)[b.dataset.l]][b.dataset.n]; return maiuscula ? c.toUpperCase() : c; };
  const pinta = () => {
    for (const b of el.querySelectorAll("[data-l]")) b.textContent = letra(b);
    for (const [f, v] of [["maiuscula", maiuscula], ["sinais", sinais]]) pe.querySelector(`[data-f="${f}"]`).setAttribute("aria-pressed", String(v));
  };
  const digita = (msg) => send({ t: "digita", ...msg });
  const faz = {
    maiuscula() { maiuscula = !maiuscula; pinta(); },
    sinais() { sinais = !sinais; pinta(); },
    espaco: () => digita({ c: " " }),
    esq: () => digita({ k: "esq" }), dir: () => digita({ k: "dir" }), apaga: () => digita({ k: "apaga" }), enter: () => digita({ k: "enter" }),
    fecha: () => send({ t: "manete", a: "teclado", v: false }),
  };
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.f) return faz[b.dataset.f]();
    digita({ c: letra(b) });
    if (maiuscula) faz.maiuscula();  // vale pra uma letra, como no celular
  });
  pinta();

  const ATALHO = { x: "espaco", y: "fecha", lb: "maiuscula", rb: "sinais", start: "enter" };
  return {
    aberto: () => !el.hidden,
    abre(sim) { el.hidden = !sim; clearInterval(apagando); if (!sim) { maiuscula = sinais = false; pinta(); } },
    /** Os botões que são atalho; true = já resolveu (o resto é andar e apertar a tecla). */
    botao(b, d) {
      if (b === "b") {
        clearInterval(apagando);
        if (d) { faz.apaga(); let n = 0; apagando = setInterval(() => { if (++n > 3) faz.apaga(); }, 90); }  // segurar apaga seguido
        return true;
      }
      if (!ATALHO[b]) return false;
      if (d) faz[ATALHO[b]]();
      return true;
    },
  };
}
