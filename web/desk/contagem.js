// Contagem regressiva: quanto falta pro Ano Novo ou pra data escolhida, e a virada. O servidor só guarda o nome e a data
// (contagem.py); quem conta é a página, pela hora do PC.
import { fogos } from "./fogos.js";
import { cada, quadros, vive } from "./relogio.js";
import { h, icon } from "./ui.js";

const HORA = 3600e3, ANTES = 12e3;  // ANTES: os fogos se preparam antes de o número tomar o cartão, com a tela ainda parada
const calmo = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Em que pé está: { fase, nome, alvo, falta }. "conta", "festa" (a primeira hora depois da data) ou "foi"; `falta` em
 *  segundos inteiros, e o zero só chega na hora exata. Sem data escolhida é o próximo Ano Novo. */
export function situacao(d, agora = Date.now()) {
  let nome = d?.nome, viva = nome, alvo = d?.quando ? +new Date(d.quando) : 0;  // sem fuso no texto: vale a hora do PC
  if (!alvo) {
    const este = new Date(agora).getFullYear(), ano = agora - new Date(este, 0, 1) < HORA ? este : este + 1;
    [nome, viva, alvo] = [`Ano Novo · ${ano}`, `Feliz ${ano}!`, +new Date(ano, 0, 1)];
  }
  if (agora < alvo) return { fase: "conta", nome, alvo, falta: Math.ceil((alvo - agora) / 1000) };
  return agora - alvo < HORA ? { fase: "festa", nome: viva, alvo, falta: 0 } : { fase: "foi", nome, alvo, falta: 0 };
}

/** Os segundos em [algarismos, nome], do maior pro menor e sem os zeros da frente: 3725 dá 01 hora, 02 min, 05 seg. */
export function partes(s) {
  const l = [[Math.floor(s / 86400), "dia", "dias"], [Math.floor(s / 3600) % 24, "hora", "horas"], [Math.floor(s / 60) % 60, "min", "min"], [s % 60, "seg", "seg"]];
  while (l.length > 1 && !l[0][0]) l.shift();
  return l.map(([n, um, mais]) => [String(n).padStart(2, "0"), n === 1 ? um : mais]);
}

let vigia = 0;
/** Fogos na virada, em todas as telas, se alguma tem a contagem. Só pra data que ainda vem: abrir a tela depois não repete. */
export function festeja(d) {
  clearTimeout(vigia);
  const { fase, alvo } = situacao(d), depois = () => { vigia = setTimeout(festeja, HORA, d); };  // o Ano Novo volta todo ano
  if (!d.tem || (fase !== "conta" && d.quando)) return;
  const olha = () => {
    const falta = alvo - Date.now();
    // de minuto em minuto: o PC pode dormir ou acertar a hora no caminho
    if (falta > ANTES) { vigia = setTimeout(olha, Math.min(falta - ANTES, 60e3)); return; }
    if (falta > -30e3 && !calmo()) fogos(alvo);
    depois();
  };
  if (fase === "conta") olha(); else depois();
}

// um algarismo: dois no mesmo lugar, o novo sobe enquanto o velho sai. A largura é fixa, então o vizinho não se mexe
function algarismo() {
  const el = h("span", "dg"), lados = [h("b"), h("b")];
  let t0 = 0;
  const passo = (_, agora) => {
    const p = Math.min(1, Math.max(0, agora - t0) / 340), k = 1 - (1 - p) ** 3;
    lados[0].style.cssText = `opacity:${k};transform:translateY(${.32 * (1 - k)}em)`;
    lados[1].style.cssText = `opacity:${Math.max(0, 1 - 2 * k)};transform:translateY(${-.32 * k}em)`;
    return p < 1;
  };
  el.append(...lados);
  return {
    el,
    poe(c, parado) {
      if (lados[0].textContent === c) return;
      lados.reverse()[0].textContent = c;
      t0 = parado ? -1e9 : performance.now();
      if (passo(0, performance.now())) vive(passo);
    },
  };
}

let regua = null;
/** Largura, em `em`, da linha mais comprida do texto quebrado em 1 a 5 linhas: o CSS fica com a que deixa a letra maior. */
function larguras(texto) {
  regua ??= document.createElement("canvas").getContext("2d");
  regua.font = '200 100px "Segoe UI Variable Display", "Segoe UI", sans-serif';
  const p = texto.split(" "), mede = (a, b) => regua.measureText(p.slice(a, b).join(" ")).width / 100;
  const melhor = (de, n) => (n === 1 ? mede(de) : Math.min(...p.slice(de).map((_, i) => Math.max(mede(de, de + i + 1), melhor(de + i + 1, n - 1)))));
  return [1, 2, 3, 4, 5].map((n) => (n > p.length ? 99 : melhor(0, n)));
}

const quandoFoi = (alvo) => new Date(alvo).toLocaleString("pt-BR", {
  day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", ...(new Date(alvo).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
});
const poeTexto = (el, t) => { if (el.textContent !== t) el.textContent = t; };

/** O formulário, no lugar da contagem: nome, dia e hora. `sai(resposta)`: { nome, quando } pra guardar, ou nada (desistiu). */
function formulario(d, sai) {
  const f = h("form", "ct-form"), campo = (tipo, nome, valor) => {
    const i = Object.assign(h("input"), { type: tipo, name: nome, value: valor });
    i.setAttribute("aria-label", { nome: "Nome", dia: "Dia", hora: "Hora" }[nome]);
    return i;
  };
  const [dia, hora] = (d.quando || "T00:00").split("T");
  const nome = Object.assign(campo("text", "nome", d.nome || ""), { maxLength: 40, placeholder: "Aniversário, viagem…", autocomplete: "off", spellcheck: false });
  const data = Object.assign(campo("date", "dia", dia), { min: "2000-01-01", max: "2099-12-31" }), relogio = campo("time", "hora", hora);
  const guarda = h("button", "on", "Salvar"), novo = h("button", "", "Ano Novo"), larga = h("button", "", "Cancelar");
  const linha = (...els) => { const l = h("div"); l.append(...els); return l; };
  novo.type = larga.type = "button";
  novo.addEventListener("click", () => sai({ nome: null, quando: null }));
  larga.addEventListener("click", () => sai());
  f.noValidate = true;  // o aviso do navegador é uma janelinha à parte: fora do lugar na área de trabalho
  f.setAttribute("data-no-drag", "");
  f.append(nome, linha(data, relogio), linha(guarda, novo, larga));
  f.addEventListener("input", (e) => e.target.classList.remove("falta"));
  f.addEventListener("keydown", (e) => {
    if (e.key === "Escape") sai();
    if (/date|time/.test(e.target.type) && (e.key === " " || e.key === "F4" || e.altKey)) e.preventDefault();  // abriam o calendário do navegador
  });
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    nome.value = nome.value.trim();
    const faltam = [nome, data, relogio].filter((i) => !i.value || !i.validity.valid);
    for (const i of faltam) i.classList.add("falta");
    if (faltam.length) faltam[0].focus(); else sai({ nome: nome.value, quando: `${data.value}T${relogio.value}` });
  });
  return f;
}

export default {
  nome: "Contagem regressiva",
  mount(el, ctx) {
    const luz = h("i", "ct-luz"), conta = h("div", "ct-conta"), titulo = h("button", "ct-nome"), linha = h("div", "ct-linha");
    const numero = h("b", "ct-dez"), viva = h("button", "ct-viva");
    let dados = {}, molde = "", casas = [], form = null, segundo = 0, brilho = 0;
    linha.setAttribute("role", "timer");
    titulo.append(h("span"));
    titulo.insertAdjacentHTML("beforeend", icon("pencil"));
    titulo.title = viva.title = "Mudar o nome e a data";
    conta.append(titulo, linha);
    el.append(luz, conta, numero, viva);

    // conta: cada grupo com seus algarismos. Mudou quantos são (acabaram os dias): a linha nova entra devagar
    const pinta = (falta) => {
      const l = partes(falta), novo = l.map(([n]) => n.length).join();
      if (novo !== molde) {
        const troca = molde && !calmo();
        molde = novo;
        casas = l.map(([n]) => ({ el: h("div", "ct-u"), nome: h("small"), as: [...n].map(algarismo) }));
        for (const c of casas) c.el.append(...c.as.map((a) => a.el), c.nome);
        // o CSS tira o tamanho da letra daqui: largura da linha em `em`, quantos grupos, e o maior deles
        for (const [k, v] of [["n", l.reduce((s, [n]) => s + n.length * .56, (l.length - 1) * .36)], ["g", l.length], ["d", l[0][0].length]]) linha.style.setProperty(`--${k}`, v);
        linha.replaceChildren(...casas.map((c) => c.el));
        l.forEach(([n], i) => [...n].forEach((c, j) => casas[i].as[j].poe(c, true)));
        if (troca) linha.animate([{ opacity: 0, transform: "scale(.94)" }, {}], { duration: 500, easing: "cubic-bezier(.23, 1, .32, 1)" });
      }
      l.forEach(([n, nome], i) => {
        [...n].forEach((c, j) => casas[i].as[j].poe(c, calmo()));
        poeTexto(casas[i].nome, l.length === 1 ? (falta === 1 ? "segundo" : "segundos") : nome);
      });
    };

    // os 10 últimos: o número toma o cartão, chega grande e assenta, e a luz bate junto
    const dez = () => {
      const falta = (situacao(dados).alvo - Date.now()) / 1000, n = Math.ceil(falta), p = n - falta;
      if (!el.isConnected || el.dataset.fase !== "dez") return false;
      if (n < 1 || n > 10) { mostra(); return false; }
      poeTexto(numero, String(n));
      const entra = 1 - (1 - Math.min(1, p / .35)) ** 4, sai = Math.max(0, (p - .84) / .16);
      numero.style.cssText = `opacity:${Math.min(1, p / .1) * (1 - sai)};transform:scale(${(1.45 - .45 * entra) * (1 - .1 * sai)})`;
      luz.style.opacity = (.35 + .05 * (10 - n)) * (.25 + .75 * Math.exp(-3.5 * p));
      return true;
    };
    // na festa a mensagem chega crescendo, e a luz respira enquanto duram os fogos
    const respira = (_, agora) => {
      const p = Math.max(0, agora - brilho) / 1000;
      if (!el.isConnected || el.dataset.fase !== "festa") return false;
      luz.style.opacity = p < 40 ? .75 + .25 * Math.cos(p * 1.6) * (1 - p / 40) : .75;
      return p < 40;
    };
    const cresce = (dt, agora) => {
      const p = Math.min(1, Math.max(0, agora - brilho) / 900);
      if (!respira(dt, agora)) return false;
      viva.style.opacity = Math.min(1, p * 4);
      viva.style.transform = p < 1 ? `scale(${1 - .35 * (1 - p) ** 4})` : "";
      if (p === 1) vive(respira);
      return p < 1;
    };

    // o que está escondido atrás não recebe clique, Tab nem a mira da manete
    const quieta = () => { conta.inert = Boolean(form) || el.dataset.fase === "dez" || el.dataset.fase === "festa"; viva.inert = Boolean(form); };

    function mostra() {
      const s = situacao(dados), fase = s.fase === "conta" && s.falta <= 10 ? "dez" : s.fase, mudou = el.dataset.fase !== fase;
      if (mudou) {
        el.dataset.fase = fase;
        luz.style.opacity = viva.style.opacity = viva.style.transform = "";
        numero.style.cssText = "";
        molde = "";
        if (fase === "dez") abre(null);
        quieta();
      }
      if (fase === "conta") pinta(s.falta);
      if (fase === "dez") {
        poeTexto(numero, String(s.falta));
        if (!calmo()) quadros(dez);
      }
      if (fase === "festa") {
        if (viva.textContent !== s.nome) {
          viva.textContent = s.nome;
          larguras(s.nome).forEach((w, i) => viva.style.setProperty(`--l${i + 1}`, w.toFixed(2)));
        }
        if (mudou && !calmo()) { brilho = performance.now(); cresce(0, brilho); quadros(cresce); }
      } else {
        poeTexto(titulo.firstChild, s.nome);
        titulo.classList.toggle("longo", s.nome.length > 22);
      }
      if (fase === "foi") {
        const texto = quandoFoi(s.alvo);
        if (mudou || linha.lastChild?.textContent !== texto) linha.replaceChildren(h("b", "", "Já foi"), h("small", "", texto));
      }
    }

    // o cartão pequeno cresce pra caber o formulário, por cima dos vizinhos e sem sair da tela
    function abre(f) {
      form?.remove();
      form = f;
      quieta();
      el.classList.toggle("ct-aberto", Boolean(f));
      el.style.translate = "";
      if (!f) return;
      el.append(f);
      const r = el.getBoundingClientRect(), volta = (fim, max) => Math.min(0, max - 8 - fim);
      el.style.translate = `${volta(r.right, innerWidth)}px ${volta(r.bottom, innerHeight)}px`;
      f.elements.nome.focus({ preventScroll: true });
    }
    for (const b of [titulo, viva]) b.addEventListener("click", () => abre(formulario(dados, (r) => { if (r) ctx.send({ t: "contagem", ...r }); abre(null); })));

    el.chega = (d) => { dados = d; mostra(); };
    // o segundo certo é o do timeout; o `cada` para com a tela coberta e acerta na volta
    cada(1000, () => {
      clearTimeout(segundo);
      if (!el.isConnected) return;
      mostra();
      segundo = setTimeout(mostra, 1002 - Date.now() % 1000);
    });
  },
  on: { contagem: (d, el) => el.chega(d) },
};
