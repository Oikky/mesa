// Monta o ajudante com o compilador C# que ja vem no Windows. So refaz se o codigo mudou.
const { execFile } = require('child_process'), fs = require('fs'), path = require('path');
module.exports = () => new Promise((ok, erro) => {
  const cs = ['ajudante.cs', 'redes.cs', 'avisos.cs', 'controles.cs', 'topo.cs', 'bluetooth.cs', 'balao.cs', 'volume.cs', 'uso.cs'].map(f => path.join(__dirname, f)), pasta = path.join(__dirname, 'gerado'), exe = path.join(pasta, 'ajudante.exe');
  if (fs.existsSync(exe) && cs.every(f => fs.statSync(exe).mtimeMs >= fs.statSync(f).mtimeMs)) return ok(exe);
  fs.mkdirSync(pasta, { recursive: true });
  // com a ilha aberta o arquivo fica preso, mas o Windows deixa mudar o nome dele
  for (const f of fs.readdirSync(pasta)) if (f.endsWith('.velho')) try { fs.unlinkSync(path.join(pasta, f)); } catch {}
  if (fs.existsSync(exe)) fs.renameSync(exe, `${exe}.${Date.now()}.velho`);
  const w = process.env.SystemRoot || 'C:\\Windows', net = path.join(w, 'Microsoft.NET', 'Framework64', 'v4.0.30319'), md = path.join(w, 'System32', 'WinMetadata');
  const refs = [...['System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll', 'System.Runtime.InteropServices.WindowsRuntime.dll'].map(f => path.join(net, f)),
    ...['Foundation', 'Media', 'Storage', 'Devices', 'Networking', 'UI', 'ApplicationModel', 'Management'].map(f => path.join(md, `Windows.${f}.winmd`))];
  execFile(path.join(net, 'csc.exe'), ['/nologo', '/target:exe', '/platform:x64', '/optimize+', '/nowarn:0649,0169', `/out:${exe}`, ...refs.map(r => `/r:${r}`), ...cs],
    { windowsHide: true }, (e, so) => e ? erro(new Error(so || e.message)) : ok(exe));
});
if (require.main === module) module.exports().then(console.log, e => { console.error(e.message); process.exit(1); });
