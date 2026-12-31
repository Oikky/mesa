// Aparelhos Bluetooth: lista, conecta, desconecta e pareia.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using Windows.Devices.Bluetooth;
using Windows.Devices.Enumeration;

static class Bluetooth {
  public class Item { public string Id, Nome; public bool Pareado, Conectado, Som; public Guid Grupo; public ulong Endereco; public bool Le; public DeviceInformation Info; }
  static readonly string[] props = { "System.Devices.Aep.IsConnected", "System.Devices.Aep.ContainerId", "System.Devices.Aep.DeviceAddress" };
  static readonly Dictionary<string, Item> vistos = new Dictionary<string, Item>(); // para achar de novo o que a pessoa clicou

  static object P(DeviceInformation d, string n) { object v; return d.Properties.TryGetValue(n, out v) ? v : null; }
  static Item Criar(DeviceInformation d, bool le) {
    var i = new Item { Id = d.Id, Nome = (d.Name ?? "").Trim(), Le = le, Info = d, Pareado = d.Pairing.IsPaired, Conectado = P(d, props[0]) as bool? == true };
    var g = P(d, props[1]); if (g is Guid) i.Grupo = (Guid)g;
    ulong e; if (ulong.TryParse(((P(d, props[2]) as string) ?? "").Replace(":", ""), System.Globalization.NumberStyles.HexNumber, null, out e)) i.Endereco = e;
    return i;
  }
  // um celular pode aparecer duas vezes (Bluetooth comum e o de baixa energia): fica uma linha so
  static List<Item> Juntar(IEnumerable<Item> todos) {
    var l = new List<Item>();
    foreach (var i in todos.Where(x => x.Nome != "").OrderBy(x => x.Le)) {
      var ja = i.Le ? l.FirstOrDefault(x => x.Nome == i.Nome || x.Grupo != Guid.Empty && x.Grupo == i.Grupo) : null;
      if (ja != null) ja.Conectado |= i.Conectado; else l.Add(i);
    }
    lock (vistos) foreach (var i in l) vistos[i.Id] = i;
    return l;
  }

  /// <summary>Os ja pareados. Nao liga a busca, que pode picotar o som.</summary>
  public static List<Item> Pareados() {
    var l = new List<Item>();
    foreach (bool le in new[] { false, true }) {
      string s = le ? BluetoothLEDevice.GetDeviceSelectorFromPairingState(true) : BluetoothDevice.GetDeviceSelectorFromPairingState(true);
      foreach (var d in DeviceInformation.FindAllAsync(s, props).Fim(5000)) l.Add(Criar(d, le));
    }
    // o Windows guarda "conectado" mesmo depois de a ligacao cair; o adaptador diz a verdade
    IntPtr radio = Radio();
    try { foreach (var i in l) i.Conectado = radio != IntPtr.Zero && (i.Le ? i.Conectado : Ligado(radio, i.Endereco)); }
    finally { if (radio != IntPtr.Zero) CloseHandle(radio); }
    l = Juntar(l);
    HashSet<Guid> som; try { som = new HashSet<Guid>(Som().Select(x => x.Key)); } catch (Exception) { som = new HashSet<Guid>(); }
    foreach (var i in l) i.Som = i.Grupo != Guid.Empty && som.Contains(i.Grupo);
    return l.OrderByDescending(x => x.Conectado).ThenByDescending(x => x.Som).ThenBy(x => x.Nome).ToList();
  }
  /// <summary>Procura aparelhos novos e avisa a cada um que aparece.</summary>
  public static void Procurar(int ms, Action<List<Item>> achou) {
    var l = new List<Item>(); var ws = new List<DeviceWatcher>(); bool mudou = false;
    foreach (bool q in new[] { false, true }) {
      bool le = q; var w = DeviceInformation.CreateWatcher(le ? BluetoothLEDevice.GetDeviceSelectorFromPairingState(false) : BluetoothDevice.GetDeviceSelectorFromPairingState(false), props);
      w.Added += (s, d) => { lock (l) { if (!d.Pairing.IsPaired && d.Pairing.CanPair) { l.Add(Criar(d, le)); mudou = true; } } };
      w.Updated += (s, d) => { lock (l) { var i = l.FirstOrDefault(x => x.Id == d.Id); if (i != null) { i.Info.Update(d); i.Nome = (i.Info.Name ?? "").Trim(); mudou = true; } } };
      w.Removed += (s, d) => { lock (l) { l.RemoveAll(x => x.Id == d.Id); mudou = true; } };
      ws.Add(w); w.Start();
    }
    try {
      for (int k = 0; k < ms; k += 500) { Thread.Sleep(500); List<Item> r = null; lock (l) if (mudou) { mudou = false; r = Juntar(l); } if (r != null) achou(r); }
    } finally { foreach (var w in ws) try { w.Stop(); } catch (Exception) { } }
  }

  static bool Esperar(string id, bool conectado, int ms) {
    for (int k = 0; k < ms; k += 500) { Thread.Sleep(500); var i = Pareados().FirstOrDefault(x => x.Id == id); if (i != null && i.Conectado == conectado) return true; }
    return false;
  }
  /// <summary>ok | ligue (so o proprio aparelho consegue conectar) | falhou</summary>
  public static string Conectar(string id) {
    var i = Pareados().FirstOrDefault(x => x.Id == id); if (i == null) return "falhou";
    if (i.Conectado) return "ok";
    if (!i.Som) return "ligue";
    Pedir(i.Grupo, 0);
    return Esperar(id, true, 10000) ? "ok" : "falhou";
  }
  public static string Desconectar(string id) {
    var i = Pareados().FirstOrDefault(x => x.Id == id); if (i == null) return "falhou";
    if (!i.Conectado) return "ok";
    if (i.Som) { Pedir(i.Grupo, 1); if (Esperar(id, false, 4000)) return "ok"; }
    if (i.Endereco != 0) Derrubar(i.Endereco);
    return Esperar(id, false, 4000) ? "ok" : "falhou";
  }
  /// <summary>ok | codigo (o aparelho pede um codigo: melhor pelo Windows) | falhou</summary>
  public static string Parear(string id) {
    Item i; lock (vistos) if (!vistos.TryGetValue(id, out i)) return "falhou";
    var c = i.Info.Pairing.Custom; bool pediuCodigo = false;
    Windows.Foundation.TypedEventHandler<DeviceInformationCustomPairing, DevicePairingRequestedEventArgs> f = (s, e) => {
      if (e.PairingKind == DevicePairingKinds.ConfirmOnly) e.Accept(); else pediuCodigo = true; // sem aceitar, o Windows recusa
    };
    c.PairingRequested += f;
    try {
      var r = c.PairAsync(DevicePairingKinds.ConfirmOnly | DevicePairingKinds.ConfirmPinMatch | DevicePairingKinds.DisplayPin | DevicePairingKinds.ProvidePin).Fim(40000).Status;
      if (r != DevicePairingResultStatus.Paired && r != DevicePairingResultStatus.AlreadyPaired) return pediuCodigo ? "codigo" : "falhou";
    } finally { c.PairingRequested -= f; }
    for (int k = 0; k < 8; k++) { // o Windows leva uns segundos para preparar o som do aparelho novo
      var p = Pareados().FirstOrDefault(x => x.Id == id);
      if (p != null && p.Conectado && k > 2) break;
      if (p != null && p.Som) { Conectar(id); break; }
      Thread.Sleep(1000);
    }
    return "ok";
  }

  /* ---------- som: o proprio driver de audio conecta e desconecta ---------- */
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IEnum { void Listar(int fluxo, uint estados, out ILista l); void Padrao(int f, int p, out IDisp d); void Pegar([MarshalAs(UnmanagedType.LPWStr)] string id, out IDisp d); }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ILista { void Quantos(out uint n); void Item(uint n, out IDisp d); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDisp { void Ativar(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); void Propriedades(uint modo, out IProps p); }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IProps { void Quantos(out uint n); void Chave(uint n, out Pk k); void Valor(ref Pk k, out Pv v); }
  [StructLayout(LayoutKind.Sequential)] struct Pk { public Guid g; public uint n; }
  [StructLayout(LayoutKind.Sequential)] struct Pv { public ushort tipo, a, b, c; public IntPtr p, q; }
  [ComImport, Guid("2A07407E-6497-4A18-9787-32F79BD0D98F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ITopo { void Quantos(out uint n); void Conector(uint n, out IConector c); }
  [ComImport, Guid("9C2C4058-23F5-41DE-877A-DF3AF236A09E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IConector { void a(); void b(); void c(); void d(); void e(); void f(); void g(); void LigadoEm([MarshalAs(UnmanagedType.LPWStr)] out string id); }
  [ComImport, Guid("28F54685-06FD-11D2-B27A-00A0C9223196"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IKs { [PreserveSig] int Propriedade(ref Kp p, uint tam, IntPtr dados, uint n, out uint volta); }
  [StructLayout(LayoutKind.Sequential)] struct Kp { public Guid g; public uint n, tipo; }
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref Pv v);

  // grupo do aparelho -> partes de som dele (musica e chamada sao separadas)
  static List<KeyValuePair<Guid, IKs>> Som() {
    var r = new List<KeyValuePair<Guid, IKs>>(); var feitos = new HashSet<string>();
    var e = (IEnum)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"))); // sem classe propria: o ajudante.cs ja tem uma e as duas se atrapalham
    ILista l; e.Listar(2, 1 | 8, out l); uint n; l.Quantos(out n); // ativos e desconectados
    for (uint k = 0; k < n; k++) try {
      IDisp d; l.Item(k, out d); object o; var g = typeof(ITopo).GUID; d.Ativar(ref g, 23, IntPtr.Zero, out o);
      IConector c; ((ITopo)o).Conector(0, out c); string id; c.LigadoEm(out id);
      if (id == null || id.IndexOf(@"\\?\bth", StringComparison.OrdinalIgnoreCase) < 0 || !feitos.Add(id)) continue;
      IProps p; d.Propriedades(0, out p); var q = new Pk { g = new Guid("8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C"), n = 2 }; Pv v; p.Valor(ref q, out v);
      if (v.tipo != 72) continue;
      var grupo = (Guid)Marshal.PtrToStructure(v.p, typeof(Guid)); PropVariantClear(ref v);
      IDisp f; e.Pegar(id, out f); g = typeof(IKs).GUID; f.Ativar(ref g, 23, IntPtr.Zero, out o);
      r.Add(new KeyValuePair<Guid, IKs>(grupo, (IKs)o));
    } catch (Exception) { }
    return r;
  }
  // 0 conecta, 1 desconecta
  static void Pedir(Guid grupo, uint oque) { foreach (var s in Som().Where(x => x.Key == grupo)) Usar(s.Value, oque, 1); }
  static int Usar(IKs k, uint oque, uint tipo) { var p = new Kp { g = new Guid("7FA06C40-B8F6-4C7E-8556-E8C33A12E54D"), n = oque, tipo = tipo }; uint v; return k.Propriedade(ref p, 24, IntPtr.Zero, 0, out v); }

  /* ---------- controle, celular e outros: derruba a ligacao ---------- */
  [StructLayout(LayoutKind.Sequential)] struct Busca { public int tam; }
  [DllImport("bthprops.cpl", SetLastError = true)] static extern IntPtr BluetoothFindFirstRadio(ref Busca b, out IntPtr radio);
  [DllImport("bthprops.cpl")] static extern bool BluetoothFindRadioClose(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(IntPtr h, uint c, ref ulong e, int n, IntPtr s, int m, out int v, IntPtr o);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Ficha {
    public int tam; public ulong endereco; public uint classe; public int conectado, lembrado, autenticado; public ulong v1, v2, u1, u2;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 248)] public string nome;
  }
  [DllImport("bthprops.cpl", CharSet = CharSet.Unicode)] static extern int BluetoothGetDeviceInfo(IntPtr radio, ref Ficha f);
  static IntPtr Radio() { // zero = Bluetooth desligado; quem pede fecha
    var b = new Busca { tam = 4 }; IntPtr r; var h = BluetoothFindFirstRadio(ref b, out r); if (h == IntPtr.Zero) return h;
    BluetoothFindRadioClose(h); return r;
  }
  static bool Ligado(IntPtr radio, ulong endereco) {
    var f = new Ficha { endereco = endereco }; f.tam = Marshal.SizeOf(typeof(Ficha));
    return BluetoothGetDeviceInfo(radio, ref f) == 0 && f.conectado != 0;
  }
  static void Derrubar(ulong endereco) {
    var r = Radio(); if (r == IntPtr.Zero) return;
    int v; DeviceIoControl(r, 0x41000C, ref endereco, 8, IntPtr.Zero, 0, out v, IntPtr.Zero);
    CloseHandle(r);
  }
#if TESTE
  public static void Provar() {
    var t = System.Diagnostics.Stopwatch.StartNew(); var l = Pareados(); Console.WriteLine("pareados em " + t.ElapsedMilliseconds + "ms");
    foreach (var i in l) Console.WriteLine("  " + i.Nome + " conectado=" + i.Conectado + " som=" + i.Som + " le=" + i.Le + " endereco=" + (i.Endereco != 0));
    foreach (var s in Som()) Console.WriteLine("som de " + (l.Where(x => x.Grupo == s.Key).Select(x => x.Nome).FirstOrDefault() ?? "?") + " aceita conectar=" + Usar(s.Value, 0, 0x200).ToString("x") + " desconectar=" + Usar(s.Value, 1, 0x200).ToString("x"));
    t.Restart(); int novos = 0; Procurar(9000, x => { novos = x.Count; Console.WriteLine("novos " + x.Count + " em " + t.ElapsedMilliseconds + "ms"); });
  }
#endif
}
#if TESTE
static class Espera { public static R Fim<R>(this Windows.Foundation.IAsyncOperation<R> o, int ms = 3000) { for (; o.Status == Windows.Foundation.AsyncStatus.Started; ms -= 5) { if (ms <= 0) { o.Cancel(); throw new TimeoutException(); } Thread.Sleep(5); } return o.GetResults(); } }
static class Prova { static void Main() { Bluetooth.Provar(); } }
#endif
