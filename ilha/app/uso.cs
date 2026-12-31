// Quem esta usando o microfone ou a camera agora. O Windows anota no registro, por programa, quando comecou e quando parou.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;
using Windows.Management.Deployment;

static class Uso {
  const string Raiz = @"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore", Soltos = "NonPackaged";
  [DllImport("advapi32.dll")] static extern int RegNotifyChangeKeyValue(SafeRegistryHandle k, bool tudo, uint oque, SafeWaitHandle e, bool depois);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint acesso, bool herda, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, uint m, StringBuilder s, ref int n);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetPackageFamilyName(IntPtr h, ref int n, StringBuilder s);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out int c);
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long abriu, out long fechou, out long nucleo, out long uso);

  static readonly Dictionary<string, string> nomes = new Dictionary<string, string>();
  static readonly Dictionary<string, int> donos = new Dictionary<string, int>(); // processo ja achado de cada um: varrer todos custa caro
  static readonly Dictionary<string, long> velhos = new Dictionary<string, long>(); // anotacao de programa que ja fechou: nao procura de novo

  static readonly AutoResetEvent mudou = new AutoResetEvent(true);
  static RegistryKey raiz; static string lido = "\"microfone\":[],\"camera\":[]"; static bool alguem;

  /// <summary>So le de novo se o Windows avisou que mudou, ou com alguem usando (o programa pode cair sem anotar o fim).</summary>
  public static string Ler(Func<string, string> T) {
    if (raiz == null && (raiz = Registry.CurrentUser.OpenSubKey(Raiz)) == null) return lido;
    if (mudou.WaitOne(0)) RegNotifyChangeKeyValue(raiz.Handle, true, 5, mudou.SafeWaitHandle, true); else if (!alguem) return lido;
    alguem = false;
    return lido = "\"microfone\":" + Lista("microphone", T) + ",\"camera\":" + Lista("webcam", T);
  }
  static string Lista(string oque, Func<string, string> T) {
    var r = new List<string>();
    using (var k = raiz.OpenSubKey(oque)) {
      if (k == null) return "[]";
      foreach (var n in k.GetSubKeyNames()) if (n != Soltos && EmUso(k, n, false)) r.Add(Nome(n, false));
      using (var s = k.OpenSubKey(Soltos)) if (s != null) foreach (var n in s.GetSubKeyNames()) if (EmUso(s, n, true)) r.Add(Nome(n, true));
    }
    alguem |= r.Count > 0;
    return "[" + string.Join(",", r.Distinct().Select(T)) + "]";
  }

  // comecou e nao parou. Programa que caiu deixa isso para tras: so vale se ele esta aberto desde antes de comecar
  static bool EmUso(RegistryKey k, string n, bool solto) {
    object i, f; using (var a = k.OpenSubKey(n)) { if (a == null) return false; i = a.GetValue("LastUsedTimeStart"); f = a.GetValue("LastUsedTimeStop"); }
    if (!(i is long) || !(f is long) || (long)i == 0 || (long)f != 0) return false;
    long desde = (long)i, v; string chave = k.Name + n; int p;
    if (velhos.TryGetValue(chave, out v) && v == desde) return false;
    if (donos.TryGetValue(n, out p) && Dele(p, n, solto, desde)) return true;
    bool achou = false;
    foreach (var q in solto ? Process.GetProcessesByName(Path.GetFileNameWithoutExtension(Caminho(n))) : Process.GetProcesses()) using (q)
      if (!achou && Dele(q.Id, n, solto, desde)) { achou = true; donos[n] = q.Id; }
    if (!achou) velhos[chave] = desde;
    return achou;
  }
  static string Caminho(string n) { return n.Replace('#', '\\'); }
  static bool Dele(int pid, string n, bool solto, long desde) {
    var h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return false;
    try {
      int vivo; long abriu, x, y, z; if (!GetExitCodeProcess(h, out vivo) || vivo != 259 || !GetProcessTimes(h, out abriu, out x, out y, out z) || abriu > desde) return false;
      int t = 1024; var s = new StringBuilder(t);
      return (solto ? QueryFullProcessImageName(h, 0, s, ref t) : GetPackageFamilyName(h, ref t, s) == 0) && string.Equals(s.ToString(), solto ? Caminho(n) : n, StringComparison.OrdinalIgnoreCase);
    } finally { CloseHandle(h); }
  }

  static string Nome(string n, bool solto) {
    string r; if (nomes.TryGetValue(n, out r)) return r;
    try {
      if (solto) r = FileVersionInfo.GetVersionInfo(Caminho(n)).FileDescription;
      else r = new PackageManager().FindPackagesForUser("", n).Select(p => p.DisplayName).FirstOrDefault();
    } catch (Exception) { }
    if (string.IsNullOrWhiteSpace(r)) r = solto ? Path.GetFileNameWithoutExtension(Caminho(n)) : n.Split('_')[0].Split('.').Last();
    return nomes[n] = r.Trim();
  }
}
