// A cápsula: os botões de cada janela numa pílula, no lugar dos que o programa desenha, solta ou maximizada, em qualquer app.
// Quem põe e move elas é a thread do capsula-fio.cjs; aqui ficam ligar, desligar e as animações que ela pede (anima.cjs).
// Liga com config/capsula.on; apagar o arquivo devolve os botões do Windows.
const { ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const koffi = require("koffi");
const anima = require("./anima.cjs");

const LIGADA = path.join(__dirname, "..", "config", "capsula.on");
const u = koffi.load("user32.dll");
const IsWindow = u.func("bool IsWindow(intptr_t)"), PostThreadMessageW = u.func("bool PostThreadMessageW(uint32, uint32, uintptr_t, intptr_t)");
const FAZ = { min: anima.minimiza, fecha: anima.fecha, perto: anima.adianta };

let fio = null, para = null, tid = 0, espera = 0;
function liga() {
  para = new Int32Array(new SharedArrayBuffer(8));
  const este = fio = new Worker(path.join(__dirname, "capsula-fio.cjs"), { workerData: { para } });
  este.on("message", (d) => { if (d.tid) tid = d.tid; else FAZ[d.faz]?.(d.h, d.selo); });
  este.on("error", (e) => { console.log(new Date().toISOString(), "[cápsula]", e); espera = Date.now() + 5000; });
  este.on("exit", () => { if (fio === este) fio = null; });  // caiu: o tick liga de novo
}
/** Espera a thread devolver as cores e sair: fechar o app com ela no meio de uma chamada do Windows derruba tudo com erro. */
function desliga() {
  if (!fio) return;
  Atomics.store(para, 0, 1);
  Atomics.wait(para, 1, 0, 800);
  fio = null;
  anima.fechar();
}

function tick() {
  const quer = fs.existsSync(LIGADA);
  if (!quer) return desliga();
  if (!fio && Date.now() > espera) liga();
  anima.abrir();  // ligaram um monitor do lado, ou uma folha caiu: abre a que falta
}

/** A barra da Mesa (pelo servidor) minimizando ou trazendo de volta: igual a clicar na cápsula. */
function janela(a, h) {
  if (!IsWindow(h)) return;
  if (a !== "min") return anima.volta(h);
  if (!fio) return anima.minimiza(h);
  fio.postMessage({ clica: a, h });
  PostThreadMessageW(tid, 0x8000, 0, 0);  // ela dorme esperando o Windows: acorda
}

module.exports = function capsula() {
  ipcMain.on("capsula-janela", (_e, a, h) => janela(a, h));
  process.on("exit", desliga);
  tick();
  setInterval(tick, 1000);
};
module.exports.volta = anima.volta;
