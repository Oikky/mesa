// Avisa na hora quando o volume ou o brilho do notebook muda por fora (tecla, roda do teclado, outro programa). O laco do
// ajudante.cs olha o volume a cada 200 ms: serve para conferir, mas e pouco para a barra da ilha acompanhar a tecla.
using System;
using System.Management;
using System.Runtime.InteropServices;
using System.Threading;

static class Saida {
  [ComImport, Guid("657804FA-D6AD-4496-8A60-352752AF4F89"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAviso { [PreserveSig] int Mudou(IntPtr dados); }
  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IVol { [PreserveSig] int Ouvir(IAviso a); [PreserveSig] int Largar(IAviso a); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDisp { void Ativar(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); void Propriedades(uint modo, out IntPtr p); void Id([MarshalAs(UnmanagedType.LPWStr)] out string id); }

  class Aviso : IAviso {
    public Action<float, bool> Dizer;
    // AUDIO_VOLUME_NOTIFICATION_DATA: quem mudou (16 bytes), mudo (4), volume de 0 a 1 (4)...
    public int Mudou(IntPtr d) {
      Interlocked.Increment(ref avisos);
      try { Dizer((float)Marshal.PtrToStructure(d + 20, typeof(float)), Marshal.ReadInt32(d, 16) != 0); } catch (Exception) { }
      return 0;
    }
  }
  static readonly Aviso aviso = new Aviso();
  static string atual; static object vol; static int avisos, vez;

  /// <summary>Sobe a cada troca de saida: volume diferente porque a saida e outra nao e "mudou o volume".</summary>
  public static int Vez { get { return vez; } }
  /// <summary>Sobe a cada aviso: uma leitura comecada antes dele ja esta velha.</summary>
  public static int Avisos { get { return Thread.VolatileRead(ref avisos); } }

  /// <summary>Ouve a saida padrao (null = nenhuma). E chamado a cada leitura e so faz algo quando ela troca.</summary>
  public static void Seguir(object disp, Action<float, bool> dizer) {
    string id = null; if (disp != null) ((IDisp)disp).Id(out id);
    if (id == atual) return;
    atual = id; vez++;
    if (vol != null) { try { ((IVol)vol).Largar(aviso); } catch (Exception) { } Marshal.ReleaseComObject(vol); vol = null; } // a saida velha pode nem existir mais
    if (id == null) return;
    object o; var g = typeof(IVol).GUID; ((IDisp)disp).Ativar(ref g, 23, IntPtr.Zero, out o);
    aviso.Dizer = dizer; vol = o;
    ((IVol)o).Ouvir(aviso);
  }
}

/// <summary>Brilho da tela do notebook. Monitor de mesa nao avisa ninguem, e ficar perguntando a ele trava a imagem.</summary>
static class Painel {
  [StructLayout(LayoutKind.Sequential)] struct Energia { public byte tomada, bateria, carga, economia; public int resta, cheia; }
  [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out Energia e);
  static ManagementEventWatcher olho;

  public static void Seguir(Action<int> dizer) {
    Energia e; if (!GetSystemPowerStatus(out e) || (e.bateria & 128) != 0) return; // sem bateria: nao e notebook
    using (var agora = new ManagementObjectSearcher(@"root\wmi", "SELECT CurrentBrightness FROM WmiMonitorBrightness")) foreach (var m in agora.Get()) dizer(Convert.ToInt32(m["CurrentBrightness"]));
    olho = new ManagementEventWatcher(@"root\wmi", "SELECT Brightness FROM WmiMonitorBrightnessEvent");
    olho.EventArrived += (s, a) => { try { dizer(Convert.ToInt32(a.NewEvent["Brightness"])); } catch (Exception) { } };
    olho.Start();
  }
}
