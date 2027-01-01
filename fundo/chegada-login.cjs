// A chegada de quem acabou de ligar o PC (chegada.cjs), num programa só dela. Quem abre é o vigia do bloqueio (fundo/bloqueio/Vigia.cs),
// com a conta da pessoa e o Electron dele, que já está na memória: fica pronta por baixo do "Bem-vindo" do Windows.
const { app, powerMonitor } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

// e já liga a Mesa: a tarefa do login só dispara uns 4 s depois do PIN, e o servidor é o que mais demora a subir. Quem chega
// depois vê que já tem uma (sozinho() em server/vigia.py). Sem a tarefa a Mesa não liga sozinha neste PC: fica assim
const RAIZ = path.join(__dirname, ".."), python = path.join(RAIZ, ".venv", "Scripts", "pythonw.exe");
if (fs.existsSync(python) && fs.existsSync(path.join(process.env.SystemRoot, "System32", "Tasks", "Mesa (servidor)")))
  spawn(python, [path.join(RAIZ, "server", "app.py")], { cwd: RAIZ, detached: true, stdio: "ignore" }).on("error", console.error).unref();

app.setPath("userData", path.join(app.getPath("appData"), "mesa-chegada"));
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");  // com a tela de bloqueio na frente ela tem que desenhar
app.on("window-all-closed", () => {});  // quem encerra é a linha de baixo
app.whenReady().then(() => {
  powerMonitor.on("lock-screen", () => app.exit(0));  // trancou de novo no meio
  return require("./chegada.cjs").login();
}).catch(console.error).finally(() => app.exit(0));
