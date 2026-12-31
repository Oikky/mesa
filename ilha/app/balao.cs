// Some com o balao de notificacao do Windows: quem avisa e a ilha. A janela do balao fica transparente e o clique passa
// por ela; nada muda nas configuracoes, e ela volta ao normal quando a ilha fecha.
using System;
using System.Runtime.InteropServices;

static class Balao {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string classe, string titulo);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr h, int cor, byte alfa, uint m);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int t);
  const int Estilo = -20, Some = 0x80000 | 0x20; // transparente, e o clique atravessa
  // shortcut: o titulo da janela muda com o idioma do Windows; outro idioma, acrescentar aqui
  static readonly string[] titulos = { "Nova notifica\u00e7\u00e3o", "New notification", "Nueva notificaci\u00f3n" };
  static readonly object vez = new object();
  static bool fim, aberto;

  static IntPtr Janela() {
    foreach (var t in titulos) { var h = FindWindow("Windows.UI.Core.CoreWindow", t); if (h != IntPtr.Zero) return h; }
    return IntPtr.Zero;
  }
  /// <summary>Esconde o balao. Devolve true quando ele acabou de abrir: chegou notificacao.</summary>
  public static bool Esconder() {
    lock (vez) {
      var h = Janela(); int oculta;
      if (fim || h == IntPtr.Zero) return false;
      int e = GetWindowLong(h, Estilo);
      if ((e & Some) != Some) { SetWindowLong(h, Estilo, e | Some); SetLayeredWindowAttributes(h, 0, 0, 2); }
      bool antes = aberto;
      aberto = DwmGetWindowAttribute(h, 14, out oculta, 4) == 0 && oculta == 0;
      return aberto && !antes;
    }
  }
  public static void Devolver() {
    lock (vez) {
      fim = true;
      var h = Janela(); if (h == IntPtr.Zero) return;
      int e = GetWindowLong(h, Estilo); if ((e & Some) != Some) return;
      SetLayeredWindowAttributes(h, 0, 255, 2); SetWindowLong(h, Estilo, e & ~Some);
    }
  }
}
