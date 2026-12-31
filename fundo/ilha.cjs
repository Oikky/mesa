// A Ilha Flutuante do Gu (pasta ilha/) no topo da tela principal: um programa à parte, aberto com o Electron das telas.
// Liga com config/ilha.on; apagar o arquivo (ou "Fechar a ilha", no botão direito dela) desliga.
const { app } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const PASTA = path.join(__dirname, "..", "ilha"), LIGADA = path.join(__dirname, "..", "config", "ilha.on");
const FECHOU = 10;  // código de saída do "Fechar a ilha" (ilha/app/main.js)
let ilha = null, espera = 0;

function abre() {
  const esta = ilha = spawn(process.execPath, [PASTA], { stdio: "inherit", env: { ...process.env, MESA_PAI: String(process.pid) } });
  const saiu = (code) => {
    if (ilha === esta) ilha = null;
    if (code === FECHOU) fs.rmSync(LIGADA, { force: true });
    else espera = Date.now() + 10000;  // caiu, ou a ilha avulsa já está aberta: tenta de novo com calma
  };
  esta.on("exit", saiu);
  esta.on("error", (e) => { console.log(new Date().toISOString(), "[ilha]", e.message); saiu(); });
}

function tick() {
  const quer = fs.existsSync(LIGADA);
  if (!quer && ilha) { ilha.kill(); ilha = null; }
  if (quer && !ilha && Date.now() > espera) abre();
}

module.exports = function liga() {
  app.on("will-quit", () => ilha?.kill());
  tick();
  setInterval(tick, 1000);
};
