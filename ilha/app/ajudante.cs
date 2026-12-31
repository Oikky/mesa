// Conversa com o Windows: musica, volume, Wi-Fi, Bluetooth, brilho e janela maximizada.
// Escreve uma linha JSON por novidade e recebe comandos pela entrada.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Windows.Devices.Radios;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Networking.Connectivity;
using Windows.Storage.Streams;

static class Espera {
  // espera um pedido ao Windows terminar, com limite de tempo
  public static R Fim<R>(this IAsyncOperation<R> o, int ms = 3000) {
    for (; o.Status == AsyncStatus.Started; ms -= 5) { if (ms <= 0) { o.Cancel(); throw new TimeoutException(); } Thread.Sleep(5); }
    return o.GetResults();
  }
}

static class Ajudante {
  static readonly StreamWriter saida = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
  static readonly Dictionary<string, string> ultimos = new Dictionary<string, string>();
  static readonly BlockingCollection<string> comandos = new BlockingCollection<string>();
  static readonly BlockingCollection<int> brilhos = new BlockingCollection<int>();

  static void Enviar(string tipo, string campos, bool sempre = false) {
    lock (ultimos) {
      string a; if (!sempre && ultimos.TryGetValue(tipo, out a) && a == campos) return;
      ultimos[tipo] = campos;
      saida.WriteLine("{\"tipo\":\"" + tipo + "\"," + campos + "}");
    }
  }
  static string T(string s) {
    var b = new StringBuilder("\"");
    foreach (char c in s ?? "") {
      if (c == '"' || c == '\\') b.Append('\\').Append(c);
      else if (c < 32 || c == 0x2028 || c == 0x2029 || char.IsSurrogate(c)) b.Append("\\u").Append(((int)c).ToString("x4"));
      else b.Append(c);
    }
    return b.Append('"').ToString();
  }
  static string N(double d) { return Math.Round(d, 1).ToString(CultureInfo.InvariantCulture); }
  static string B(bool b) { return b ? "true" : "false"; }
  static void Tente(Action a) { try { a(); } catch (Exception) { } }

  static void Main() {
    SetProcessDPIAware();
    Fio(() => {
      var e = new StreamReader(Console.OpenStandardInput()); string l;
      while ((l = e.ReadLine()) != null) comandos.Add(l);
      Balao.Devolver();
      Environment.Exit(0); // a ilha fechou
    });
    Fio(LacoBrilho);
    int volta = 0;
    while (true) {
      string c;
      if (comandos.TryTake(out c, 200)) { do Tente(() => Executar(c)); while (comandos.TryTake(out c)); volta = 0; }
      Tente(() => Enviar("janela", "\"estado\":" + T(Janela())));
      Tente(LerVolume);
      if (volta % 5 == 1) Tente(() => Topo.Conferir(ilha));
      if (volta % 5 == 0) Tente(LerMusica);
      if (volta % 5 == 2 || Avisos.Lendo && Balao.Esconder()) Tente(() => Avisos.Ler(T, Enviar));
      if (volta % 10 == 0) Tente(LerRadios);
      if (volta % 10 == 4) Tente(() => Enviar("botoes", Controles.Ler(), false));
      if (volta % 10 == 6) Tente(() => Enviar("uso", Uso.Ler(T)));
      volta++;
    }
  }
  static IntPtr ilha; // a janela da ilha, avisada pelo main.js
  static void Fio(ThreadStart f) { new Thread(f, 256 * 1024) { IsBackground = true }.Start(); }

  static void Executar(string c) {
    if (c.StartsWith("aviso ")) { var a = c.Split(' '); Avisos.Comando(a[1], a[2].Split(',').Select(uint.Parse).ToArray()); Avisos.Ler(T, Enviar); return; }
    if (c.StartsWith("botao ")) { var a = c.Split(' '); Fio(() => { Tente(() => Controles.Mudar(a[1], int.Parse(a[2]))); Tente(LerRadios); Tente(() => Enviar("botoes", Controles.Ler() + ",\"pronto\":true", true)); }); return; }
    if (c.StartsWith("ilha ")) { ilha = new IntPtr(long.Parse(c.Substring(5))); return; }
    if (c == "hotspot") { string d = "\"nome\":null"; Tente(() => d = Controles.DadosHotspot(T)); Enviar("hotspot", d, true); return; }
    if (c == "redes") { Fio(MandarRedes); return; }
    if (c == "aparelhos") { Fio(MandarAparelhos); return; }
    if (c == "procurar") { Fio(ProcurarAparelhos); return; }
    if (c.StartsWith("aparelho ")) {
      var a = c.Split(' '); string id = Encoding.UTF8.GetString(Convert.FromBase64String(a[2]));
      Fio(() => {
        lock (ligando) {
          string r = "falhou"; Tente(() => r = a[1] == "conectar" ? Bluetooth.Conectar(id) : a[1] == "parear" ? Bluetooth.Parear(id) : Bluetooth.Desconectar(id));
          MandarAparelhos(); Enviar("aparelho", "\"id\":" + T(id) + ",\"acao\":" + T(a[1]) + ",\"resultado\":" + T(r), true);
        }
      });
      return;
    }
    if (c.StartsWith("conectar ")) {
      var q = c.Split(' '); Func<string, string> d = x => Encoding.UTF8.GetString(Convert.FromBase64String(x));
      string rede = d(q[1]), senha = q[2] == "-" ? null : d(q[2]);
      Fio(() => {
        lock (conectando) {
          string r = "falhou"; Tente(() => r = Wifi.Conectar(rede, senha));
          Enviar("conexao", "\"rede\":" + T(rede) + ",\"resultado\":" + T(r), true);
          Tente(LerRadios); MandarLista(false);
        }
      });
      return;
    }
    var m = Regex.Match(c, @"^(\w+)(?: (\w+))?$"); string n = m.Groups[1].Value, v = m.Groups[2].Value;
    if (n == "volume") { Volume(x => { var g = Guid.Empty; x.SetMasterVolumeLevelScalar(Math.Min(100, int.Parse(v)) / 100f, ref g); if (v != "0") x.SetMute(false, ref g); }); return; }
    if (n == "mudo") { Volume(x => { var g = Guid.Empty; bool q; x.GetMute(out q); x.SetMute(!q, ref g); }); return; }
    if (n == "brilho") { brilhos.Add(Math.Min(100, int.Parse(v))); return; }
    if (n == "wifi" || n == "bluetooth") {
      if (Radio.RequestAccessAsync().Fim() != RadioAccessStatus.Allowed) return;
      var tipo = n == "wifi" ? RadioKind.WiFi : RadioKind.Bluetooth;
      foreach (var r in Radio.GetRadiosAsync().Fim().Where(x => x.Kind == tipo))
        r.SetStateAsync(v == "on" ? RadioState.On : RadioState.Off).Fim(4000);
      return;
    }
    var s = Sessao(); if (s == null) return;
    if (n == "tocar") s.TryTogglePlayPauseAsync().Fim(1000);
    else if (n == "proxima") s.TrySkipNextAsync().Fim(1000);
    else if (n == "anterior") s.TrySkipPreviousAsync().Fim(1000);
    else if (n == "ir") s.TryChangePlaybackPositionAsync(long.Parse(v) * 10000000).Fim(1000);
  }

  /* ---------- musica ---------- */
  static GlobalSystemMediaTransportControlsSessionManager ger;
  static string faixa = "", capa = ""; static int tentativas;
  static GlobalSystemMediaTransportControlsSession Sessao() {
    if (ger == null) ger = GlobalSystemMediaTransportControlsSessionManager.RequestAsync().Fim();
    return ger.GetCurrentSession();
  }
  static void LerMusica() {
    var s = Sessao();
    if (s == null) { faixa = capa = ""; Enviar("musica", "\"nada\":true"); return; }
    var p = s.TryGetMediaPropertiesAsync().Fim(); var l = s.GetTimelineProperties();
    bool toca = s.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
    double pos = l.Position.TotalSeconds, dur = l.EndTime.TotalSeconds;
    if (toca && l.LastUpdatedTime.Year > 2000) pos += (DateTimeOffset.Now - l.LastUpdatedTime).TotalSeconds;
    if (dur > 0) pos = Math.Min(pos, dur);
    string id = p.Title + "|" + p.Artist;
    if (id != faixa) { faixa = id; capa = ""; tentativas = 5; Enviar("capa", "\"dados\":\"\"", true); }
    Enviar("musica", "\"titulo\":" + T(p.Title) + ",\"artista\":" + T(p.Artist) + ",\"tocando\":" + B(toca) + ",\"pos\":" + N(pos) + ",\"dur\":" + N(dur));
    if (tentativas <= 0) return; // a capa costuma chegar um pouco depois do titulo
    tentativas--;
    if (p.Thumbnail == null) return;
    using (var f = p.Thumbnail.OpenReadAsync().Fim()) using (var e = new DataReader(f)) {
      if (f.Size == 0 || f.Size > 8000000) return;
      var o = e.LoadAsync((uint)f.Size); var d = new byte[Espera.Fim(o)]; e.ReadBytes(d);
      string b = Convert.ToBase64String(d);
      if (b != capa) { capa = b; Enviar("capa", "\"dados\":\"" + b + "\",\"app\":" + T(s.SourceAppUserModelId), true); }
    }
  }

  /* ---------- Wi-Fi e Bluetooth ---------- */
  static void LerRadios() {
    string w = "null", b = "null";
    foreach (var r in Radio.GetRadiosAsync().Fim()) {
      if (r.Kind == RadioKind.WiFi) w = B(r.State == RadioState.On);
      if (r.Kind == RadioKind.Bluetooth) b = B(r.State == RadioState.On);
    }
    var c = NetworkInformation.GetInternetConnectionProfile();
    bool sem = c != null && c.IsWlanConnectionProfile;
    Enviar("radios", "\"wifi\":" + w + ",\"bluetooth\":" + b + ",\"rede\":" + T(sem ? c.ProfileName : "") + ",\"internet\":" + B(c != null));
  }

  static readonly object conectando = new object();
  static void MandarRedes() {
    MandarLista(true); Tente(Wifi.Procurar);
    Thread.Sleep(3500); MandarLista(false); // o Windows leva uns segundos para achar as redes
  }
  static void MandarLista(bool procurando) {
    string l = "null";
    Tente(() => l = "[" + string.Join(",", Wifi.Listar().Select(r => "{\"nome\":" + T(r.Nome) + ",\"sinal\":" + r.Sinal + ",\"acesso\":" + T(r.Tipo) + ",\"salva\":" + B(r.Perfil != "") + ",\"conectada\":" + B(r.Conectada) + "}")) + "]");
    Enviar("redes", "\"lista\":" + l + ",\"procurando\":" + B(procurando), true);
  }

  static readonly object ligando = new object(), buscando = new object();
  static string Aparelhos(IEnumerable<Bluetooth.Item> l) { return "[" + string.Join(",", l.Select(i => "{\"id\":" + T(i.Id) + ",\"nome\":" + T(i.Nome) + ",\"conectado\":" + B(i.Conectado) + ",\"som\":" + B(i.Som) + "}")) + "]"; }
  static void MandarAparelhos() { string l = "null"; Tente(() => l = Aparelhos(Bluetooth.Pareados())); Enviar("aparelhos", "\"lista\":" + l, true); }
  static void ProcurarAparelhos() {
    if (!Monitor.TryEnter(buscando)) return; // ja esta procurando
    string l = "[]";
    try { Enviar("novos", "\"lista\":[],\"procurando\":true", true); Tente(() => Bluetooth.Procurar(15000, x => { l = Aparelhos(x); Enviar("novos", "\"lista\":" + l + ",\"procurando\":true", true); })); }
    finally { Enviar("novos", "\"lista\":" + l + ",\"procurando\":false", true); Monitor.Exit(buscando); }
  }

  /* ---------- volume ---------- */
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerador { }
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
  interface IEnum { int Enum_(); [PreserveSig] int GetDefaultAudioEndpoint(int fluxo, int papel, out IDisp d); }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
  interface IDisp { void Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
  interface IVol {
    int a(); int b(); int c(); int d();
    void SetMasterVolumeLevelScalar(float v, ref Guid g); int e(); void GetMasterVolumeLevelScalar(out float v);
    int f(); int g(); int h(); int i();
    void SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); void GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
  }
  static readonly IEnum disp = (IEnum)new Enumerador();
  static void Volume(Action<IVol> f) {
    IDisp d; if (disp.GetDefaultAudioEndpoint(0, 1, out d) != 0) { Tente(() => Saida.Seguir(null, null)); Enviar("volume", "\"nivel\":null"); return; }
    Tente(() => Saida.Seguir(d, MandarVolume));
    object o; var id = typeof(IVol).GUID; d.Activate(ref id, 23, IntPtr.Zero, out o);
    try { f((IVol)o); } finally { Marshal.ReleaseComObject(o); Marshal.ReleaseComObject(d); }
  }
  static void LerVolume() {
    Volume(x => { int a = Saida.Avisos; float v; bool q; x.GetMasterVolumeLevelScalar(out v); x.GetMute(out q); if (a == Saida.Avisos) MandarVolume(v, q); }); // chegou aviso no meio: ele ja mandou o valor novo
  }
  static void MandarVolume(float v, bool q) { Enviar("volume", "\"nivel\":" + Math.Round(v * 100) + ",\"mudo\":" + B(q) + ",\"saida\":" + Saida.Vez); }

  /* ---------- brilho do monitor principal (DDC/CI), em fio proprio porque o monitor responde devagar ---------- */
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Fisico { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string nome; }
  [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr m, out uint n);
  [DllImport("dxva2.dll")] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] Fisico[] f);
  [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, Fisico[] f);
  [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(IntPtr h, out uint min, out uint at, out uint max);
  [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(IntPtr h, uint v);
  static void LacoBrilho() {
    uint min = 0, at = 0, max = 0;
    Func<Func<IntPtr, bool>, bool> monitor = f => {
      uint n; var m = MonitorFromPoint(new P(), 1);
      if (!GetNumberOfPhysicalMonitorsFromHMONITOR(m, out n) || n == 0) return false;
      var v = new Fisico[n]; if (!GetPhysicalMonitorsFromHMONITOR(m, n, v)) return false;
      try { return f(v[0].h); } finally { DestroyPhysicalMonitors(n, v); }
    };
    bool tem = false;
    for (int i = 0; i < 3 && !tem; i++) { try { tem = monitor(h => GetMonitorBrightness(h, out min, out at, out max)) && max > min; } catch { } if (!tem) Thread.Sleep(400); }
    Enviar("brilho", tem ? "\"nivel\":" + Math.Round((at - min) * 100.0 / (max - min)) : "\"nivel\":null");
    Tente(() => Painel.Seguir(v => Enviar("painel", "\"nivel\":" + v)));
    while (true) {
      int x = brilhos.Take(), y; while (brilhos.TryTake(out y)) x = y; // so o ultimo pedido importa
      if (tem) Tente(() => monitor(h => SetMonitorBrightness(h, min + (uint)Math.Round(x * (max - min) / 100.0))));
    }
  }

  /* ---------- janela em primeiro plano: livre | maximizada | telacheia ---------- */
  [StructLayout(LayoutKind.Sequential)] struct P { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct R { public int L, T, D, B; }
  [StructLayout(LayoutKind.Sequential)] struct MI { public int cb; public R m, w; public uint f; }
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(P p, uint f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MI i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  static string janela = "livre";
  static string Janela() {
    IntPtr h = GetForegroundWindow(); if (h == IntPtr.Zero) return janela;
    var c = new StringBuilder(80); GetClassName(h, c, 80); string n = c.ToString();
    var i = new MI(); i.cb = Marshal.SizeOf(typeof(MI)); GetMonitorInfo(MonitorFromWindow(h, 2), ref i);
    if ((i.f & 1) == 0) return janela; // outro monitor
    if (n == "Progman" || n == "WorkerW") return janela = "livre";
    R r; GetWindowRect(h, out r);
    bool cobre = r.L <= i.m.L && r.T <= i.m.T && r.D >= i.m.D && r.B >= i.m.B;
    bool borda = (GetWindowLong(h, -16) & 0xC00000) == 0xC00000;
    if (cobre && !borda && n != "Windows.UI.Core.CoreWindow") return janela = "telacheia";
    return janela = IsZoomed(h) ? "maximizada" : "livre";
  }
}
