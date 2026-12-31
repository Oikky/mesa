// Lista as redes Wi-Fi e conecta, pela API do proprio Windows (wlanapi).
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security;
using System.Text;
using System.Threading;

class Rede { public string Nome, Perfil; public byte[] Ssid; public uint Sinal; public int Aut, Cifra; public bool Segura, Conectada; public string Tipo { get { return !Segura || Aut == 1 ? "aberta" : Aut == 4 || Aut == 7 || Aut == 9 ? "senha" : "outra"; } } }

static class Wifi {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Placa { public Guid id; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string nome; public int estado; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Disponivel {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string perfil;
    public uint tam; [MarshalAs(UnmanagedType.ByValArray, SizeConst = 32)] public byte[] ssid;
    public int bss; public uint quantos; public int conectavel; public uint motivo, fisicos;
    [MarshalAs(UnmanagedType.ByValArray, SizeConst = 8)] public int[] tipos;
    public int mais; public uint sinal; public int segura, aut, cifra; public uint marcas, reservado;
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Pedido { public int modo; public string perfil; public IntPtr ssid, bssid; public int bss; public uint marcas; }
  [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(uint v, IntPtr r, out uint n, out IntPtr h);
  [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr h, IntPtr r);
  [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr l);
  [DllImport("wlanapi.dll")] static extern int WlanScan(IntPtr h, ref Guid i, IntPtr s, IntPtr d, IntPtr r);
  [DllImport("wlanapi.dll")] static extern int WlanGetAvailableNetworkList(IntPtr h, ref Guid i, uint m, IntPtr r, out IntPtr l);
  [DllImport("wlanapi.dll")] static extern int WlanConnect(IntPtr h, ref Guid i, ref Pedido p, IntPtr r);
  [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanSetProfile(IntPtr h, ref Guid i, uint m, string xml, string s, bool troca, IntPtr r, out uint motivo);
  [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanGetProfile(IntPtr h, ref Guid i, string n, IntPtr r, out IntPtr xml, ref uint m, out uint a);
  [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanDeleteProfile(IntPtr h, ref Guid i, string n, IntPtr r);
  [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr p);

  delegate R ComPlaca<R>(IntPtr h, Guid i);
  static R Usar<R>(ComPlaca<R> f) {
    uint v; IntPtr h, l; Certo(WlanOpenHandle(2, IntPtr.Zero, out v, out h));
    try {
      Certo(WlanEnumInterfaces(h, IntPtr.Zero, out l));
      Placa? p = null;
      try {
        for (int n = Marshal.ReadInt32(l), k = 0; k < n; k++) {
          var x = (Placa)Marshal.PtrToStructure(l + 8 + k * Marshal.SizeOf(typeof(Placa)), typeof(Placa));
          if (p == null || x.estado == 1) p = x; // prefere a placa que ja esta conectada
        }
      } finally { WlanFreeMemory(l); }
      if (p == null) throw new Exception("sem placa");
      return f(h, p.Value.id);
    } finally { WlanCloseHandle(h, IntPtr.Zero); }
  }
  static void Certo(int e) { if (e != 0) throw new Exception("erro " + e); }

  public static void Procurar() { Usar((h, i) => WlanScan(h, ref i, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero)); }
  public static List<Rede> Listar() { return Usar((h, i) => Listar(h, i)); }
  static List<Rede> Listar(IntPtr h, Guid i) {
    IntPtr l; Certo(WlanGetAvailableNetworkList(h, ref i, 0, IntPtr.Zero, out l));
    try {
      var r = new List<Rede>();
      for (int n = Marshal.ReadInt32(l), k = 0; k < n; k++) {
        var d = (Disponivel)Marshal.PtrToStructure(l + 8 + k * Marshal.SizeOf(typeof(Disponivel)), typeof(Disponivel));
        if (d.tam == 0 || d.tam > 32) continue; // rede oculta
        var s = d.ssid.Take((int)d.tam).ToArray();
        r.Add(new Rede { Nome = Encoding.UTF8.GetString(s), Ssid = s, Perfil = d.perfil ?? "", Sinal = d.sinal, Segura = d.segura != 0, Aut = d.aut, Cifra = d.cifra, Conectada = (d.marcas & 1) != 0 });
      }
      return r.GroupBy(x => x.Nome).Select(g => g.OrderByDescending(x => x.Conectada).ThenByDescending(x => x.Perfil != "").ThenByDescending(x => x.Sinal).First())
        .OrderByDescending(x => x.Conectada).ThenByDescending(x => x.Perfil != "").ThenByDescending(x => x.Sinal).ToList();
    } finally { WlanFreeMemory(l); }
  }

  /// <summary>Devolve "ok", "senha" (precisa digitar ou esta errada), "sumiu" ou "falhou".</summary>
  public static string Conectar(string nome, string senha) {
    return Usar((h, i) => {
      var redes = Listar(h, i); var r = redes.FirstOrDefault(x => x.Nome == nome); var antes = redes.FirstOrDefault(x => x.Conectada);
      if (r == null) return "sumiu";
      if (r.Conectada) return "ok";
      if (r.Perfil == "" && r.Tipo == "senha" && senha == null) return "senha";
      string perfil = r.Perfil != "" ? r.Perfil : r.Nome, velho = null; bool novo = r.Perfil == "" || senha != null;
      if (novo) {
        if (r.Perfil != "") velho = LerPerfil(h, i, perfil);
        uint m; if (WlanSetProfile(h, ref i, 0, Xml(perfil, r, senha), null, true, IntPtr.Zero, out m) != 0) return "falhou";
      }
      if (Entrar(h, i, perfil) && Esperar(h, i, nome)) return "ok";
      // nao deu: desfaz o que foi salvo e volta para a rede de antes
      if (novo) { uint m; if (velho != null) WlanSetProfile(h, ref i, 0, velho, null, true, IntPtr.Zero, out m); else WlanDeleteProfile(h, ref i, perfil, IntPtr.Zero); }
      if (antes != null && antes.Perfil != "" && !Listar(h, i).Any(x => x.Conectada)) Entrar(h, i, antes.Perfil);
      return r.Tipo == "senha" ? "senha" : "falhou";
    });
  }
  static bool Entrar(IntPtr h, Guid i, string perfil) { var p = new Pedido { perfil = perfil, bss = 1 }; return WlanConnect(h, ref i, ref p, IntPtr.Zero) == 0; }
  static bool Esperar(IntPtr h, Guid i, string nome) {
    for (int k = 0; k < 30; k++) { Thread.Sleep(500); try { if (Listar(h, i).Any(x => x.Conectada && x.Nome == nome)) return true; } catch { } }
    return false;
  }
  static string LerPerfil(IntPtr h, Guid i, string n) {
    IntPtr x; uint m = 0, a; if (WlanGetProfile(h, ref i, n, IntPtr.Zero, out x, ref m, out a) != 0) return null;
    try { return Marshal.PtrToStringUni(x); } finally { WlanFreeMemory(x); }
  }
  public static string Xml(string perfil, Rede r, string senha) {
    string seg = r.Tipo == "aberta"
      ? "<authEncryption><authentication>open</authentication><encryption>none</encryption><useOneX>false</useOneX></authEncryption>"
      : "<authEncryption><authentication>" + (r.Aut == 9 ? "WPA3SAE" : r.Aut == 4 ? "WPAPSK" : "WPA2PSK") + "</authentication><encryption>" + (r.Cifra == 2 ? "TKIP" : "AES") + "</encryption><useOneX>false</useOneX></authEncryption>" +
        "<sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>" + SecurityElement.Escape(senha) + "</keyMaterial></sharedKey>";
    return "<?xml version=\"1.0\"?><WLANProfile xmlns=\"http://www.microsoft.com/networking/WLAN/profile/v1\"><name>" + SecurityElement.Escape(perfil) +
      "</name><SSIDConfig><SSID><hex>" + BitConverter.ToString(r.Ssid).Replace("-", "") + "</hex></SSID></SSIDConfig><connectionType>ESS</connectionType><connectionMode>auto</connectionMode><MSM><security>" +
      seg + "</security></MSM></WLANProfile>";
  }
}
