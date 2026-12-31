// Botoes da central do Windows: modo aviao, luz noturna, assistente de foco, hotspot e bateria.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using Windows.Networking.Connectivity;
using Windows.Networking.NetworkOperators;

[ComImport, Guid("6bff4732-81ec-4ffb-ae67-b6c1bc29631f"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFoco { [PreserveSig] int Ler([MarshalAs(UnmanagedType.LPWStr)] out string perfil); [PreserveSig] int Mudar([MarshalAs(UnmanagedType.LPWStr)] string perfil); }
[ComImport, Guid("db3afbfb-08e6-46c6-aa70-bf9a34c30ab7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAviao { [PreserveSig] int Suporta(out int s); [PreserveSig] int Lista(out IntPtr l); [PreserveSig] int Ler(out int ligado, out int x, out int motivo); [PreserveSig] int Mudar(int ligado); }

static class Controles {
  [StructLayout(LayoutKind.Sequential)] struct Energia { public byte tomada, marcas, porcento, economia; public uint resta, total; }
  [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out Energia e);
  static readonly string[] focos = { "Unrestricted", "PriorityOnly", "AlarmsOnly" };
  const string Perfil = "Microsoft.QuietHoursProfile.";
  const string ChaveLuz = @"Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate";

  static object Criar(string g) { return Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid(g))); }
  static IFoco Foco() { return (IFoco)Criar("f53321fa-34f8-4b7f-b9a3-361877cb94cf"); }
  static IAviao Aviao() { return (IAviao)Criar("581333f6-28db-41be-bc7a-ff201f12f3f6"); }
  static NetworkOperatorTetheringManager Hotspot() {
    var p = NetworkInformation.GetInternetConnectionProfile();
    if (p == null || NetworkOperatorTetheringManager.GetTetheringCapabilityFromConnectionProfile(p) != TetheringCapability.Enabled) return null;
    return NetworkOperatorTetheringManager.CreateFromConnectionProfile(p);
  }
  static byte[] Luz() { using (var r = Registry.CurrentUser.OpenSubKey(ChaveLuz)) { var d = r == null ? null : r.GetValue("Data") as byte[]; return d != null && d.Length > 25 && (d[18] == 0x13 || d[18] == 0x15) ? d : null; } }

  // null = este PC nao tem; a ilha esconde ou apaga o botao
  static string Um(Func<string> f) { try { return f(); } catch (Exception) { return "null"; } }
  public static string Ler() {
    return "\"foco\":" + Um(() => { string p; if (Foco().Ler(out p) != 0) return "null"; int n = Array.IndexOf(focos, p.Replace(Perfil, "")); return n < 0 ? "null" : n.ToString(); }) +
      ",\"aviao\":" + Um(() => { int s, a, b, c; var r = Aviao(); if (r.Suporta(out s) != 0 || s == 0 || r.Ler(out a, out b, out c) != 0) return "null"; return a == 0 ? "1" : "0"; }) +
      ",\"luz\":" + Um(() => { var d = Luz(); return d == null ? "null" : d[18] == 0x15 ? "1" : "0"; }) +
      ",\"hotspot\":" + Um(() => { var h = Hotspot(); return h == null ? "null" : h.TetheringOperationalState == TetheringOperationalState.On ? "1" : "0"; }) +
      ",\"bateria\":" + Um(() => { Energia e; return !GetSystemPowerStatus(out e) || (e.marcas & 128) != 0 || e.porcento > 100 ? "null" : e.porcento.ToString(); });
  }

  /// <summary>Nome e senha do hotspot. So e lido quando a pessoa abre a tela dele.</summary>
  public static string DadosHotspot(Func<string, string> T) {
    var h = Hotspot(); if (h == null) return "\"nome\":null";
    var c = h.GetCurrentAccessPointConfiguration();
    return "\"nome\":" + T(c.Ssid) + ",\"senha\":" + T(c.Passphrase) + ",\"ligado\":" + (h.TetheringOperationalState == TetheringOperationalState.On ? "true" : "false") + ",\"aparelhos\":" + h.ClientCount;
  }

  public static void Mudar(string o, int v) {
    if (o == "foco") Foco().Mudar(Perfil + focos[v]);
    else if (o == "aviao") Aviao().Mudar(v == 1 ? 0 : 1);
    else if (o == "luz") MudarLuz(v == 1);
    else if (o == "hotspot") { var h = Hotspot(); if (h == null) return; if (v == 1) h.StartTetheringAsync().Fim(15000); else h.StopTetheringAsync().Fim(15000); }
  }

  // O Windows nao tem comando para a luz noturna: guarda o estado no registro e obedece quando ele muda.
  static void MudarLuz(bool sim) {
    var d = Luz(); if (d == null || (d[18] == 0x15) == sim) return;
    var n = new List<byte>(d);
    if (sim) { n[18] = 0x15; n.InsertRange(23, new byte[] { 0x10, 0x00 }); } else { n[18] = 0x13; n.RemoveRange(23, 2); }
    long t = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds; // hora da mudanca
    for (int i = 10; i < 15; i++, t >>= 7) n[i] = (byte)((t & 127) | (i < 14 ? 128 : 0));
    using (var r = Registry.CurrentUser.OpenSubKey(ChaveLuz, true)) r.SetValue("Data", n.ToArray(), RegistryValueKind.Binary);
  }
}
