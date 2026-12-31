// Miniaturas ao vivo de várias janelas (o próprio Windows desenha, por cima da página): o Alt+Tab, o Palco e as prévias da barra.
const koffi = require("koffi");

const dwm = koffi.load("dwmapi.dll");
const MR = koffi.struct("MiniRect", { l: "int", t: "int", r: "int", b: "int" });
const MS = koffi.struct("MiniSize", { cx: "int", cy: "int" });
// os structs do DWM são empacotados de 1 em 1 byte
koffi.pack("MiniProps", { dwFlags: "uint32", rcDestination: MR, rcSource: MR, opacity: "uint8", fVisible: "int", fSourceClientAreaOnly: "int" });
const Registrar = dwm.func("int DwmRegisterThumbnail(intptr_t, intptr_t, _Out_ intptr_t *)");
const Soltar = dwm.func("int DwmUnregisterThumbnail(intptr_t)");
const Tamanho = dwm.func("int DwmQueryThumbnailSourceSize(intptr_t, _Out_ MiniSize *)");
const Atualizar = dwm.func("int DwmUpdateThumbnailProperties(intptr_t, MiniProps *)");
const zero = { l: 0, t: 0, r: 0, b: 0 };

/** `dona()`: a nossa janela, onde elas aparecem. Devolve { poe(lista), solta() }. */
module.exports = function miniaturas(dona) {
  const minis = new Map();  // janela -> { id, cx, cy, op: transparência de agora, pra: aonde ela vai sozinha }
  let relogio = 0, antes = 0;
  const solta = () => {
    clearInterval(relogio);
    relogio = 0;
    for (const m of minis.values()) if (m.id) Soltar(m.id);
    minis.clear();
  };
  /** Leva cada uma até a transparência dela; quem chegou em zero sai de vez. */
  const anda = () => {
    const passo = (Date.now() - antes) * 1.6;
    antes = Date.now();
    let falta = false;
    for (const [h, m] of minis) {
      if (m.pra == null) continue;
      m.op = m.pra > m.op ? Math.min(m.pra, m.op + passo) : Math.max(m.pra, m.op - passo);
      if (m.id) Atualizar(m.id, { dwFlags: 4, rcDestination: zero, rcSource: zero, opacity: Math.round(m.op), fVisible: 1, fSourceClientAreaOnly: 0 });
      if (m.op !== m.pra) falta = true;
      else if (!m.pra) { if (m.id) Soltar(m.id); minis.delete(h); }
    }
    if (!falta) { clearInterval(relogio); relogio = 0; }
  };
  /** Uma por janela, cada uma dentro da `area` dela (px de verdade, relativos à nossa janela), sem distorcer. Surgem de leve,
   *  e quem sai da lista se desfaz. Com `o` (0 a 1) quem manda na transparência é a página; `topo` põe essa por cima das
   *  outras (quem chega primeiro na lista fica por baixo); `limite`: o máximo que ela pode crescer. */
  const poe = (lista) => {
    const nossa = dona();
    for (const [h, m] of minis) if (!lista.some((j) => j.h === h)) m.pra = 0;
    for (const { h, x, y, w, a, o, topo: cima = false, limite = Infinity } of nossa ? lista : []) {
      let m = minis.get(h);
      if (m?.id && cima && !m.cima) { Soltar(m.id); minis.delete(h); m = null; }
      if (!m) {
        const alca = [0], s = {};
        m = { id: 0, op: 0, pra: null };
        minis.set(h, m);
        if (Registrar(nossa, h, alca) === 0) {  // senão, janela que sumiu: fica o ícone da página
          Tamanho(alca[0], s);
          if (s.cx && s.cy) Object.assign(m, { id: alca[0], cx: s.cx, cy: s.cy }); else Soltar(alca[0]);
        }
      }
      m.cima = cima;
      m.pra = o == null ? 255 : null;
      if (o != null) m.op = 255 * o;
      if (!m.id) continue;
      const escala = Math.min(w / m.cx, a / m.cy, limite), lw = Math.round(m.cx * escala), la = Math.round(m.cy * escala);
      const l = Math.round(x + (w - lw) / 2), topo = Math.round(y + (a - la) / 2);
      Atualizar(m.id, { dwFlags: 0x0d, rcDestination: { l, t: topo, r: l + lw, b: topo + la }, rcSource: zero, opacity: Math.round(m.op), fVisible: 1, fSourceClientAreaOnly: 0 });
    }
    if (!relogio && [...minis.values()].some((m) => m.pra != null && m.pra !== m.op || m.pra === 0)) { antes = Date.now(); relogio = setInterval(anda, 16); }
  };
  return { poe, solta };
};
