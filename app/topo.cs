// Garante que a ilha fica mesmo por cima. As vezes (ao ligar o PC, por exemplo) o Windows
// deixa a janela marcada como "sempre no topo", mas atras das janelas comuns.
using System;
using System.Runtime.InteropServices;

static class Topo {
  [DllImport("user32.dll")] static extern IntPtr GetTopWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint q);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr depois, int x, int y, int l, int a, uint m);
  const uint SemMexer = 0x13; // sem mover, sem mudar o tamanho, sem pegar o foco
  static bool NoTopo(IntPtr h) { return (GetWindowLong(h, -20) & 8) != 0; }

  /// <summary>Ha alguma janela comum na frente da ilha?</summary>
  public static bool Atras(IntPtr ilha) {
    if (!NoTopo(ilha)) return true;
    int n = 0;
    for (IntPtr h = GetTopWindow(IntPtr.Zero); h != IntPtr.Zero && h != ilha && n++ < 2000; h = GetWindow(h, 2))
      if (IsWindowVisible(h) && !NoTopo(h)) return true;
    return false;
  }
  /// <summary>Devolve true se precisou consertar.</summary>
  public static bool Conferir(IntPtr ilha) {
    if (ilha == IntPtr.Zero || !IsWindow(ilha) || !IsWindowVisible(ilha) || !Atras(ilha)) return false;
    SetWindowPos(ilha, new IntPtr(-1), 0, 0, 0, 0, SemMexer);
    if (Atras(ilha)) { SetWindowPos(ilha, new IntPtr(-2), 0, 0, 0, 0, SemMexer); SetWindowPos(ilha, new IntPtr(-1), 0, 0, 0, 0, SemMexer); }
    return true;
  }
}
