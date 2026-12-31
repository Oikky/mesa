// Manete nas telas: um destaque (.mira) que anda pelos botões da página. O server/manete.py lê os botões e o
// app.py escolhe qual página recebe; não depende do foco da janela (a barra nunca tem foco).
import { h } from "./ui.js";

const EIXO = { cima: [0, -1], baixo: [0, 1], esq: [-1, 0], dir: [1, 0] };
const meio = (r) => [r.x + r.width / 2, r.y + r.height / 2];

/** O melhor pra um lado: o mais perto naquela direção, preferindo quem está alinhado. `rects` = [{x, y, width, height}]. */
export function vizinho(de, rects, lado) {
  const [ex, ey] = EIXO[lado], [cx, cy] = meio(de);
  let melhor = -1, nota = Infinity;
  rects.forEach((r, i) => {
    const [x, y] = meio(r), frente = (x - cx) * ex + (y - cy) * ey;
    if (frente < 4) return;
    // distância de lado entre as bordas: quem está na mesma linha (ou coluna) não perde nada
    const torto = ex ? Math.max(0, Math.max(de.y, r.y) - Math.min(de.y + de.height, r.y + r.height))
      : Math.max(0, Math.max(de.x, r.x) - Math.min(de.x + de.width, r.x + r.width));
    const desvio = Math.abs(ex ? y - cy : x - cx), n = frente + torto * 3 + desvio * .3 + (ex && torto ? 300 : 0);  // pros lados, só sai da linha se ela acabou
    if (n < nota) { nota = n; melhor = i; }
  });
  return melhor;
}

/**
 * alvos: seletor do que dá pra escolher; inicio: por onde começar. camadas: [[seletor, fecha(el)]], o que abre por cima (o último visível manda).
 * volta(): o B sem camada aberta. sai(lado): não tem mais nada pra lá. botoes: { y() {}, start() {} }.
 * dica: texto do rodapé com os botões. Devolve quem recebe a mensagem do servidor.
 */
export function manete({ alvos, inicio, camadas = [], volta, sai, botoes = {}, dica }) {
  let mira = null, onde = null, segurado = null, origem = null;  // origem: quem abriu o menu, pra voltar nele
  const legenda = dica && h("div", "legenda", dica);
  const visivel = (el) => el.checkVisibility({ opacityProperty: false }) && !el.closest("[inert]");
  const camada = () => camadas.map(([s, fecha]) => [document.querySelector(s), fecha]).filter(([el]) => el && visivel(el)).pop();
  const lista = () => {
    const c = camada();
    return [...(c ? c[0].querySelectorAll("button, input[type=range]") : document.querySelectorAll(alvos))].filter(visivel);
  };
  const aponta = (el) => {
    mira?.classList.remove("mira");
    mira = el || null;
    if (!mira) return legenda?.remove();
    mira.classList.add("mira");
    mira.scrollIntoView({ block: "nearest", inline: "nearest" });
    onde = mira.getBoundingClientRect();
    if (legenda && !legenda.isConnected) document.body.append(legenda);
  };
  /** Começa (ou recomeça: a página redesenhou, abriu um menu) pelo mais perto de onde estava. */
  const entra = () => {
    const l = lista();
    if (!l.length) return aponta(null);
    if (!onde || camada()) return aponta((!camada() && l.find((el) => el.matches(inicio || alvos))) || l.find((el) => "inicio" in el.dataset) || l.find((el) => el.getAttribute("aria-label") !== "Fechar") || l[0]);
    const [x, y] = meio(onde), longe = (el) => { const [a, b] = meio(el.getBoundingClientRect()); return Math.hypot(a - x, b - y); };
    aponta(l.reduce((m, el) => (longe(el) < longe(m) ? el : m)));
  };
  const vale = () => mira?.isConnected && lista().includes(mira);

  /** Fader e barrinha: a direção muda o valor em vez de andar. */
  function ajusta(lado) {
    if (mira.getAttribute("role") === "slider" && (lado === "cima" || lado === "baixo")) {
      const r = mira.getBoundingClientRect(), v = Number(mira.getAttribute("aria-valuenow")) + (lado === "cima" ? 4 : -4);
      const em = { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.bottom - (Math.max(0, Math.min(100, v)) / 100) * r.height };
      mira.dispatchEvent(new MouseEvent("mousedown", em));
      mira.dispatchEvent(new MouseEvent("mouseup", em));
      return true;
    }
    if (mira.type === "range" && (lado === "esq" || lado === "dir")) {
      mira.value = Number(mira.value) + (lado === "dir" ? 1 : -1) * (mira.max - mira.min) / 40;
      mira.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }
    return false;
  }

  function anda(lado) {
    if (!vale()) return entra();
    if (ajusta(lado)) return;
    const l = lista().filter((el) => el !== mira), i = vizinho(mira.getBoundingClientRect(), l.map((el) => el.getBoundingClientRect()), lado);
    if (i >= 0) aponta(l[i]);
    else if (!camada()) sai?.(lado);
  }

  /** O A é o botão do mouse: apertar e soltar (o que é "segure pra confirmar" funciona igual). */
  function aperta(desce) {
    if (desce) {
      if (!vale()) return entra();
      segurado = mira;
    }
    if (!segurado) return;
    mexe(desce);
    if (desce) return;
    const el = segurado;
    segurado = null;
    if (el.isConnected && el === mira) abrindo(el, () => el.click());
  }

  function mexe(desce) {
    const [clientX, clientY] = meio(segurado.getBoundingClientRect()), em = { bubbles: true, cancelable: true, button: 0, clientX, clientY };
    segurado.dispatchEvent(new PointerEvent(desce ? "pointerdown" : "pointerup", em));
    segurado.dispatchEvent(new MouseEvent(desce ? "mousedown" : "mouseup", em));
  }

  /** Faz algo que pode abrir um menu por cima: se abriu, já cai nele. */
  function abrindo(el, faz) {
    const tinha = camada()?.[0];
    faz();
    const tem = camada()?.[0];
    if (!tem || tem === tinha) return;
    if (!tinha) origem = el;
    entra();
  }

  function recebe({ b, d }) {
    if (b === "zera") { onde = null; b = "some"; }
    if (b === "some") {
      if (segurado) mexe(false);  // solta sem clicar: senão o "segure pra desligar" disparava depois
      segurado = null;
      return aponta(null);
    }
    if (b === "entra") return entra();
    if (b === "a") return aperta(d);
    if (!d) return;
    if (EIXO[b]) return anda(b);
    if (b === "x") {
      if (!vale()) return entra();
      const r = mira.getBoundingClientRect();
      return abrindo(mira, () => mira.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: r.x + r.width * .6, clientY: r.y + r.height * .6 })));
    }
    if (b === "b") {
      const c = camada();
      if (!c) {
        volta?.();
        if (mira && !vale()) entra();  // a lista fechou, a página continua
        return;
      }
      c[1](c[0]);
      return !camada() && origem?.isConnected && visivel(origem) ? aponta(origem) : entra();
    }
    if (!botoes[b]) return;
    const el = mira;
    abrindo(el, botoes[b]);
    if (el && !vale()) entra();
  }

  // pegou no mouse: o destaque sai da frente
  let px = null;
  addEventListener("mousemove", (e) => {
    if (!e.isTrusted || !mira) { px = null; return; }
    px ||= [e.screenX, e.screenY];
    if (Math.hypot(e.screenX - px[0], e.screenY - px[1]) > 12) { px = null; aponta(null); }
  }, true);
  return recebe;
}
