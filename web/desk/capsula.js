// A pílula da janela da frente. O app fundo/ diz qual é, põe a nossa janela em cima dela e faz o que os botões pedem.
import { $, icon, teima } from "./ui.js";

const pilula = $(document, ".pilula"), nome = $(pilula, "span"), img = $(pilula, "img");
let de = 0;
// 14 + 22 + 10 do ícone, o nome, e 3 botões; a sobra é o respiro da janela
const mede = () => window.capsula?.largura(Math.ceil(nome.scrollWidth) + 184);
document.fonts.ready.then(mede);  // com a letra reserva a conta sai menor
$(pilula, '[data-a="min"]').innerHTML = icon("chevron-down");
$(pilula, '[data-a="max"]').innerHTML = icon("app-window");
$(pilula, '[data-a="fecha"]').innerHTML = icon("x");

window.capsula?.cabe((px) => { pilula.style.maxWidth = `${px - 12}px`; });
window.capsula?.ver(({ h, titulo }) => {
  nome.textContent = titulo;
  mede();
  document.fonts.ready.then(mede);
  if (h === de) return;
  de = h;
  teima(img, `/palco-icon/${h}`);
  pilula.classList.remove("troca");
  void pilula.offsetWidth;  // recomeça a entrada
  pilula.classList.add("troca");
});
pilula.addEventListener("mousedown", (e) => { if (e.button === 0 && !e.target.closest("button")) window.capsula?.faz("pega"); });
pilula.addEventListener("dblclick", (e) => { if (!e.target.closest("button")) window.capsula?.faz("max"); });
pilula.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) window.capsula?.faz(b.dataset.a); });

// a barra da Mesa minimiza e traz de volta pelo servidor: ele avisa aqui, pra janela animar igual
function conecta() {
  const ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => ws.send(JSON.stringify({ t: "capsula", a: "entrei" }));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "capsula-janela") window.capsula?.janela(m.a, m.h); };
  ws.onclose = () => setTimeout(conecta, 2000);
}
if (window.capsula) conecta();
