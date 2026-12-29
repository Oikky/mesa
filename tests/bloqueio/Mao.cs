// A mão e o olho do teste da tela de bloqueio: digita e fotografa lá na área do PIN. Só roda dentro do Sandbox (testar.ps1).
//   Mao lanca ...    como SYSTEM, abre a si mesmo na área segura com o resto dos argumentos
//   Mao roteiro saida passo passo...    e500 espera 500 ms; dTEXTO digita (~ é Enter, ^ é Esc); mata; fNOME fotografa e anota quem está na frente
using System; using System.Diagnostics; using System.Drawing; using System.Drawing.Imaging; using System.IO; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Windows.Forms;
static class Mao {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Inicio { public int cb; public string r, desktop, titulo; public int x, y, w, h, cx, cy, cor, marcas; public short mostra, r2; public IntPtr r3, entra, sai, erro; }
    [StructLayout(LayoutKind.Sequential)] struct Aberto { public IntPtr processo, thread; public int pid, tid; }
    [DllImport("advapi32")] static extern bool OpenProcessToken(IntPtr p, uint a, out IntPtr t);
    [DllImport("advapi32")] static extern bool DuplicateTokenEx(IntPtr t, uint a, IntPtr s, int l, int ty, out IntPtr n);
    [DllImport("advapi32")] static extern bool SetTokenInformation(IntPtr t, int c, ref int v, int n);
    [DllImport("advapi32", CharSet = CharSet.Unicode)] static extern bool CreateProcessAsUserW(IntPtr t, string app, StringBuilder cmd, IntPtr a, IntPtr b, bool h, uint f, IntPtr e, string d, ref Inicio i, out Aberto o);
    [DllImport("user32")] static extern void keybd_event(byte vk, byte sc, uint f, IntPtr e);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern short VkKeyScanW(char c);
    [DllImport("user32")] static extern IntPtr WindowFromPoint(Point p);
    [DllImport("user32")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);

    static void Tecla(char c) {
        short k = c == '~' ? (short)13 : c == '^' ? (short)27 : VkKeyScanW(c);
        bool maiuscula = (k & 0x100) != 0;
        if (maiuscula) keybd_event(16, 0, 0, IntPtr.Zero);
        keybd_event((byte)k, 0, 0, IntPtr.Zero); Thread.Sleep(30); keybd_event((byte)k, 0, 2, IntPtr.Zero);
        if (maiuscula) keybd_event(16, 0, 2, IntPtr.Zero);
        Thread.Sleep(60);
    }
    static string NaFrente() {
        int pid; var t = SystemInformation.PrimaryMonitorSize;
        GetWindowThreadProcessId(WindowFromPoint(new Point(t.Width / 2, t.Height / 2)), out pid);
        try { return Process.GetProcessById(pid).ProcessName; } catch (ArgumentException) { return "ninguem"; }
    }
    static void Main(string[] a) {
        if (a[0] == "lanca") {
            IntPtr eu, novo; Aberto f; int sessao = Process.GetProcessesByName("winlogon")[0].SessionId;
            var i = new Inicio { desktop = @"winsta0\winlogon" }; i.cb = Marshal.SizeOf(i);
            OpenProcessToken(Process.GetCurrentProcess().Handle, 0xF01FF, out eu); DuplicateTokenEx(eu, 0x2000000, IntPtr.Zero, 2, 1, out novo); SetTokenInformation(novo, 12, ref sessao, 4);
            CreateProcessAsUserW(novo, null, new StringBuilder("\"" + Application.ExecutablePath + "\" " + string.Join(" ", a, 1, a.Length - 1)), IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, null, ref i, out f);
            return;
        }
        var linhas = new StringBuilder();
        for (int i = 2; i < a.Length; i++) {
            string p = a[i];
            if (p == "mata") foreach (var e in Process.GetProcessesByName("electron")) e.Kill();
            else if (p[0] == 'e') Thread.Sleep(int.Parse(p.Substring(1)));
            else if (p[0] == 'd') foreach (char c in p.Substring(1)) Tecla(c);
            else {
                var t = SystemInformation.VirtualScreen;
                using (var b = new Bitmap(t.Width, t.Height)) { using (var g = Graphics.FromImage(b)) g.CopyFromScreen(t.Left, t.Top, 0, 0, t.Size); b.Save(Path.Combine(Path.GetDirectoryName(a[1]), p.Substring(1) + ".jpg"), ImageFormat.Jpeg); }
                linhas.AppendLine(p.Substring(1) + "=" + NaFrente());
            }
        }
        File.WriteAllText(a[1], linhas.ToString());
    }
}
