// A mão e o olho do teste da tela de bloqueio: digita e fotografa lá na área do PIN. Só roda dentro do Sandbox (testar.ps1).
//   Mao lanca ...    como SYSTEM, abre a si mesmo na área segura com o resto dos argumentos
//   Mao roteiro saida passo passo...    e500 espera 500 ms; dTEXTO digita (~ é Enter, ^ é Esc), qTEXTO digita voando; mata; fNOME fotografa e anota quem está na frente;
//                                       z900 congela a tela do Windows por 900 ms (e segue apertando); s cala o som: ele sairia nas caixas do PC de verdade;
//                                       v congela o vídeo da nossa tela, com a página viva
//   e, com a manete virtual:             l liga ela; b4096 aperta um botão (t1 e t2, os gatilhos) e manda junto a tecla que o Windows mandaria
//                                       (no Sandbox ele não manda); kc3 só a tecla: o toque que chega primeiro no Windows; r5:40 segura assim por 40 ms
//   Mao instala ViGEmBus.inf            o driver da manete virtual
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

    static void Tecla(char c, int aperta = 30, int solta = 60) {
        short k = c == '~' ? (short)13 : c == '^' ? (short)27 : VkKeyScanW(c);
        bool maiuscula = (k & 0x100) != 0;
        if (maiuscula) keybd_event(16, 0, 0, IntPtr.Zero);
        keybd_event((byte)k, 0, 0, IntPtr.Zero); Thread.Sleep(aperta); keybd_event((byte)k, 0, 2, IntPtr.Zero);
        if (maiuscula) keybd_event(16, 0, 2, IntPtr.Zero);
        Thread.Sleep(solta);
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Saidas { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISaidas { void _1(); void Padrao(int fluxo, int papel, out ISaida s); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISaida { void Abre(ref Guid q, int onde, IntPtr p, out IVolume v); }
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IVolume { void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8(); void _9(); void _10(); void _11(); void Mudo(bool sim, IntPtr quem); }
    static void Cala() { ISaida s; IVolume v; var q = typeof(IVolume).GUID; ((ISaidas)new Saidas()).Padrao(0, 0, out s); s.Abre(ref q, 23, IntPtr.Zero, out v); v.Mudo(true, IntPtr.Zero); }

    // ---- a manete virtual: o ViGEmBus, que o testar.ps1 copia deste PC
    [StructLayout(LayoutKind.Sequential)] struct Aparelho { public int cb; public Guid classe; public int n; public IntPtr r; }
    [DllImport("setupapi", SetLastError = true)] static extern IntPtr SetupDiCreateDeviceInfoList(ref Guid c, IntPtr h);
    [DllImport("setupapi", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool SetupDiCreateDeviceInfoW(IntPtr s, string n, ref Guid c, string d, IntPtr h, int f, ref Aparelho a);
    [DllImport("setupapi", SetLastError = true)] static extern bool SetupDiSetDeviceRegistryPropertyW(IntPtr s, ref Aparelho a, int p, byte[] b, int n);
    [DllImport("setupapi", SetLastError = true)] static extern bool SetupDiCallClassInstaller(int f, IntPtr s, ref Aparelho a);
    [DllImport("newdev", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool UpdateDriverForPlugAndPlayDevicesW(IntPtr h, string id, string inf, int f, out bool reinicia);
    [DllImport("cfgmgr32", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_Interface_ListW(ref Guid g, string id, char[] b, int n, int f);
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFileW(string f, uint a, int s, IntPtr x, int d, int m, IntPtr t);
    [DllImport("kernel32", SetLastError = true)] static extern bool DeviceIoControl(IntPtr h, uint c, byte[] e, int ne, byte[] s, int ns, out int n, IntPtr o);
    static IntPtr bus;
    static void Exige(bool deu) { if (!deu) throw new System.ComponentModel.Win32Exception(); }
    static void Pede(uint codigo, params byte[][] partes) { int n; var b = new MemoryStream(); foreach (var p in partes) b.Write(p, 0, p.Length); Exige(DeviceIoControl(bus, codigo, b.ToArray(), (int)b.Length, new byte[64], 64, out n, IntPtr.Zero)); }
    [DllImport("ntdll")] static extern int NtSuspendProcess(IntPtr h);
    [DllImport("ntdll")] static extern int NtResumeProcess(IntPtr h);
    static void Congela(int ms) { foreach (var p in Process.GetProcessesByName("LogonUI")) { var h = p.Handle; NtSuspendProcess(h); new Thread(delegate () { Thread.Sleep(ms); NtResumeProcess(h); }).Start(); } }
    static byte[] I(int v) { return BitConverter.GetBytes(v); }
    static void Instala(string inf) {
        const string id = @"Nefarius\ViGEmBus\Gen1"; var sistema = new Guid("4d36e97d-e325-11ce-bfc1-08002be10318"); var a = new Aparelho(); a.cb = Marshal.SizeOf(a); bool reinicia; var nome = Encoding.Unicode.GetBytes(id + "\0\0");
        var s = SetupDiCreateDeviceInfoList(ref sistema, IntPtr.Zero);
        Exige(SetupDiCreateDeviceInfoW(s, "System", ref sistema, null, IntPtr.Zero, 1, ref a)); Exige(SetupDiSetDeviceRegistryPropertyW(s, ref a, 1, nome, nome.Length));
        Exige(SetupDiCallClassInstaller(0x19, s, ref a)); Exige(UpdateDriverForPlugAndPlayDevicesW(IntPtr.Zero, id, inf, 1, out reinicia));
    }
    static void Liga() {
        var g = new Guid("96E42B22-F5E9-42F8-B043-ED0F932F014F"); var c = new char[1000]; CM_Get_Device_Interface_ListW(ref g, null, c, c.Length, 0);
        bus = CreateFileW(new string(c).Split('\0')[0], 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); Exige(bus != (IntPtr)(-1));
        Pede(0x2AA00C, I(8), I(1)); Pede(0x2AA004, I(16), I(1), I(0), I(0x028E045E)); Thread.Sleep(300);
    }
    static void Segura(int botoes) { Pede(0x2AA808, I(20), I(1), new[] { (byte)botoes, (byte)(botoes >> 8), (byte)((botoes >> 16 & 1) * 255), (byte)((botoes >> 17 & 1) * 255) }, new byte[8]); }
    static readonly byte[] VKS = { 0xCB, 0xCC, 0xCD, 0xCE, 0xCF, 0xD0, 0xD1, 0xD2, 0xC8, 0xC7, 0, 0, 0xC3, 0xC4, 0xC5, 0xC6, 0xC9, 0xCA };  // VK_GAMEPAD_*, na ordem dos bits
    static void Aperta(int botao) {
        byte vk = VKS[(int)Math.Log(botao, 2)];
        Segura(botao); keybd_event(vk, 0, 0, IntPtr.Zero); Thread.Sleep(90);
        Segura(0); keybd_event(vk, 0, 2, IntPtr.Zero); Thread.Sleep(160);
    }

    /// Quem aparece no meio e embaixo (onde abre o teclado do Windows): se não for a tela viva nos dois, o intruso.
    static string NaFrente() {
        string quem = ""; var t = SystemInformation.PrimaryMonitorSize;
        foreach (var y in new[] { .5, .9 }) {
            int pid; GetWindowThreadProcessId(WindowFromPoint(new Point(t.Width / 2, (int)(t.Height * y))), out pid);
            try { quem = Process.GetProcessById(pid).ProcessName; } catch (ArgumentException) { quem = "ninguem"; }
            if (quem != "electron") break;
        }
        return quem;
    }
    static void Main(string[] a) {
        if (a[0] == "lanca") {
            IntPtr eu, novo; Aberto f; int sessao = Process.GetProcessesByName("winlogon")[0].SessionId;
            var i = new Inicio { desktop = @"winsta0\winlogon" }; i.cb = Marshal.SizeOf(i);
            OpenProcessToken(Process.GetCurrentProcess().Handle, 0xF01FF, out eu); DuplicateTokenEx(eu, 0x2000000, IntPtr.Zero, 2, 1, out novo); SetTokenInformation(novo, 12, ref sessao, 4);
            CreateProcessAsUserW(novo, null, new StringBuilder("\"" + Application.ExecutablePath + "\" " + string.Join(" ", a, 1, a.Length - 1)), IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, null, ref i, out f);
            return;
        }
        if (a[0] == "instala") { Instala(a[1]); return; }
        var linhas = new StringBuilder();
        for (int i = 2; i < a.Length; i++) {
            string p = a[i];
            if (p == "mata") foreach (var e in Process.GetProcessesByName("electron")) e.Kill();
            else if (p[0] == 'e') Thread.Sleep(int.Parse(p.Substring(1)));
            else if (p == "l") Liga();
            else if (p == "s") Cala();
            else if (p == "v") foreach (var o in new System.Management.ManagementObjectSearcher("SELECT ProcessId FROM Win32_Process WHERE Name='electron.exe' AND CommandLine LIKE '%--type=gpu-process%'").Get()) NtSuspendProcess(Process.GetProcessById((int)(uint)o["ProcessId"]).Handle);
            else if (p[0] == 'z') Congela(int.Parse(p.Substring(1)));
            else if (p[0] == 'b') Aperta(int.Parse(p.Substring(1)));
            else if (p[0] == 't') Aperta(p == "t1" ? 0x10000 : 0x20000);
            else if (p[0] == 'r') { var q = p.Substring(1).Split(':'); Segura(int.Parse(q[0])); Thread.Sleep(int.Parse(q[1])); }
            else if (p[0] == 'k') { byte vk = Convert.ToByte(p.Substring(1), 16); keybd_event(vk, 0, 0, IntPtr.Zero); Thread.Sleep(80); keybd_event(vk, 0, 2, IntPtr.Zero); }
            else if (p[0] == 'd') foreach (char c in p.Substring(1)) Tecla(c);
            else if (p[0] == 'q') foreach (char c in p.Substring(1)) Tecla(c, 15, 15);
            else {
                var t = SystemInformation.VirtualScreen;
                using (var b = new Bitmap(t.Width, t.Height)) { using (var g = Graphics.FromImage(b)) g.CopyFromScreen(t.Left, t.Top, 0, 0, t.Size); b.Save(Path.Combine(Path.GetDirectoryName(a[1]), p.Substring(1) + ".jpg"), ImageFormat.Jpeg); }
                linhas.AppendLine(p.Substring(1) + "=" + NaFrente());
            }
        }
        File.WriteAllText(a[1], linhas.ToString());
    }
}
