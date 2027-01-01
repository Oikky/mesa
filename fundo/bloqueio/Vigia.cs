// A tela de bloqueio da Mesa por cima da do Windows: no Win+L, no "Bloquear" e ao ligar o PC. Um .exe com dois papéis:
//   serviço: mantém um vigia na área de trabalho segura (onde fica a tela do PIN, e só SYSTEM entra) de quem está no PC;
//   /vigia: trancou, cobre de preto na hora e abre a tela viva (main.cjs) por cima; destrancou, sai, e o serviço abre outro.
//     Ao ligar o PC, também lê os arquivos da Mesa enquanto ninguém digita e, com o PIN aceito, abre a chegada (Win.Chega).
// Quem tranca e confere o PIN continua sendo o Windows: a tela dele fica embaixo, com o teclado. Daqui só se lê, pela
// acessibilidade, quantas bolinhas há no campo e a mensagem de erro (o PIN só passa por aqui com a manete em uso). Qualquer falha
// tira a nossa da frente e fica a dele.
// Roda como SYSTEM: o "Bloqueio da Mesa.ps1" compila e instala em Program Files, onde programa comum não escreve.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("Mesa (tela de bloqueio)")]

enum Trava { Livre, Trancada, Ninguem }  // Ninguem: o PC acabou de ligar (ou saíram da conta)

static class Win {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Inicio { public int cb; public string r, desktop, titulo; public int x, y, w, h, cx, cy, cor, marcas; public short mostra, r2; public IntPtr r3, entra, sai, erro; }
    [StructLayout(LayoutKind.Sequential)] struct Aberto { public IntPtr processo, thread; public int pid, tid; }
    [StructLayout(LayoutKind.Sequential)] struct Entrada { public int cb, quando; }
    [StructLayout(LayoutKind.Sequential)] struct Lados { public int x, y, x2, y2; }
    [StructLayout(LayoutKind.Sequential)] struct Pad { public int pacote; public ushort botoes; public byte lt, rt; public short lx, ly, rx, ry; }

    [DllImport("advapi32", SetLastError = true)] static extern bool OpenProcessToken(IntPtr p, uint acesso, out IntPtr t);
    [DllImport("advapi32", SetLastError = true)] static extern bool DuplicateTokenEx(IntPtr t, uint acesso, IntPtr s, int nivel, int tipo, out IntPtr novo);
    [DllImport("advapi32", SetLastError = true)] static extern bool SetTokenInformation(IntPtr t, int qual, ref int v, int n);
    [DllImport("advapi32", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CreateProcessAsUserW(IntPtr t, string app, StringBuilder cmd, IntPtr a, IntPtr b, bool herda, uint modo, IntPtr env, string pasta, ref Inicio i, out Aberto f);
    [DllImport("kernel32")] public static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32", SetLastError = true)] static extern IntPtr CreateJobObjectW(IntPtr s, IntPtr nome);
    [DllImport("kernel32", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr g, int qual, byte[] v, int n);
    [DllImport("kernel32", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr g, IntPtr p);
    [DllImport("kernel32")] public static extern int WTSGetActiveConsoleSessionId();
    [DllImport("wtsapi32")] static extern bool WTSQuerySessionInformationW(IntPtr s, int id, int qual, out IntPtr p, out int n);
    [DllImport("wtsapi32")] static extern void WTSFreeMemory(IntPtr p);
    [DllImport("wtsapi32")] public static extern bool WTSRegisterSessionNotification(IntPtr janela, int quais);
    [DllImport("wtsapi32")] static extern bool WTSQueryUserToken(int id, out IntPtr t);
    [DllImport("userenv", SetLastError = true)] static extern bool CreateEnvironmentBlock(out IntPtr env, IntPtr t, bool herda);
    [DllImport("userenv")] static extern bool DestroyEnvironmentBlock(IntPtr env);
    [DllImport("advapi32", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool LogonUserW(string quem, string onde, string senha, int tipo, int como, out IntPtr t);
    [DllImport("user32")] static extern IntPtr OpenInputDesktop(uint f, bool herda, uint acesso);
    [DllImport("user32")] static extern bool CloseDesktop(IntPtr d);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool GetUserObjectInformationW(IntPtr h, int qual, StringBuilder s, int n, out int falta);
    [DllImport("user32")] static extern bool GetLastInputInfo(ref Entrada e);
    [DllImport("user32")] public static extern short GetAsyncKeyState(int vk);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string classe, string titulo);
    [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern bool PostMessageW(IntPtr h, int m, IntPtr w, IntPtr l);
    [DllImport("user32")] static extern void keybd_event(byte vk, byte sc, uint f, IntPtr e);
    [DllImport("user32")] static extern IntPtr WindowFromPoint(Point p);
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out Lados r);
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr janela);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr janela, IntPtr d);
    [DllImport("gdi32")] static extern int SetStretchBltMode(IntPtr d, int modo);
    [DllImport("gdi32")] static extern bool StretchBlt(IntPtr d, int x, int y, int l, int a, IntPtr de, int dx, int dy, int dl, int da, uint op);
    [DllImport("xinput1_4")] static extern int XInputGetState(int i, out Pad p);
    [DllImport("user32")] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);
    [DllImport("user32")] public static extern IntPtr RegisterPowerSettingNotification(IntPtr janela, ref Guid qual, int modo);

    public static readonly string Pasta = AppDomain.CurrentDomain.BaseDirectory;

    public static void Log(string s) {
        try {
            var f = new FileInfo(Path.Combine(Pasta, "dados", "bloqueio.log"));
            f.Directory.Create();
            if (f.Exists && f.Length > 300000) f.Delete();
            File.AppendAllText(f.FullName, DateTime.Now.ToString("dd/MM HH:mm:ss.fff ") + s + "\r\n");
        } catch (IOException) { }
    }

    /// Abre este mesmo .exe como vigia, na área de trabalho segura da sessão `id`. `grupo`: ele e tudo que ele abrir; fechou o
    /// grupo (ou quem segura ele caiu), o Windows encerra todos.
    public static Process AbreVigia(int id, out IntPtr grupo) {
        IntPtr meu, novo;
        Aberto f;
        var i = new Inicio { desktop = @"winsta0\winlogon" };
        i.cb = Marshal.SizeOf(i);
        var limites = new byte[144];  // JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        limites[17] = 0x28;  // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, e BREAKAWAY_OK: a chegada segue depois dele
        grupo = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
        Exige(SetInformationJobObject(grupo, 9, limites, limites.Length));
        Exige(OpenProcessToken(Process.GetCurrentProcess().Handle, 0xF01FF, out meu));
        Exige(DuplicateTokenEx(meu, 0x2000000, IntPtr.Zero, 2, 1, out novo));
        Exige(SetTokenInformation(novo, 12, ref id, 4));  // TokenSessionId
        Exige(CreateProcessAsUserW(novo, null, new StringBuilder("\"" + Application.ExecutablePath + "\" /vigia"), IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, Pasta, ref i, out f));
        Exige(AssignProcessToJobObject(grupo, f.processo));
        var p = Process.GetProcessById(f.pid);
        foreach (var h in new[] { meu, novo, f.processo, f.thread }) CloseHandle(h);
        return p;
    }
    static void Exige(bool deu) { if (!deu) throw new Win32Exception(); }

    /// O que o "Bloqueio da Mesa.ps1" anotou: de quem é a Mesa (o SID) e a pasta dela.
    static readonly Lazy<string[]> Mesa = new Lazy<string[]>(delegate {
        try { return File.ReadAllLines(Path.Combine(Pasta, "mesa.txt")); } catch (IOException) { return new string[0]; }
    });

    /// Abre a chegada (fundo/chegada-login.cjs) na área de trabalho de quem entrou, com a conta e os poderes da pessoa, por baixo
    /// do "Bem-vindo". Falso: o Windows ainda está carregando a conta, tentar de novo.
    public static bool Chega(int id) {
        IntPtr t, env;
        Aberto f;
        if (Mesa.Value.Length < 2) return true;
        if (!WTSQueryUserToken(id, out t)) return false;
        try {
            if (new WindowsIdentity(t).User.Value != Mesa.Value[0]) return true;  // outra pessoa: a Mesa não abre pra ela
            using (var perfil = Microsoft.Win32.Registry.Users.OpenSubKey(Mesa.Value[0])) if (perfil == null) return false;
            Exige(CreateEnvironmentBlock(out env, t, false));
            var i = new Inicio { desktop = @"winsta0\default" };
            i.cb = Marshal.SizeOf(i);
            var cmd = new StringBuilder("\"" + Path.Combine(Pasta, @"electron\electron.exe") + "\" \"" + Path.Combine(Mesa.Value[1], @"fundo\chegada-login.cjs") + "\"");
            bool deu = CreateProcessAsUserW(t, null, cmd, IntPtr.Zero, IntPtr.Zero, false, 0x01000400, env, Mesa.Value[1], ref i, out f);  // fora do grupo, ambiente em Unicode
            int erro = Marshal.GetLastWin32Error();
            DestroyEnvironmentBlock(env);
            if (!deu) throw new Win32Exception(erro);
            CloseHandle(f.processo);
            CloseHandle(f.thread);
            Log("chegada aberta");
        } catch (Win32Exception e) { Log("chegada: " + e.Message); }
        finally { CloseHandle(t); }
        return true;
    }

    /// Lê o que a Mesa abre ao ligar (config/aquece.txt, do server/bloqueio.py), com o PC parado esperando o PIN: lido uma vez, o
    /// Windows guarda na memória e o antivírus não confere de novo. Mais de uma vez, porque ele só fica pronto uns 10 s depois da nossa
    /// tela, e o que foi lido antes não conta: a volta que demora é a dele. A lista qualquer programa pode mudar, então quem lê é uma
    /// conta do Windows sem poder nenhum, e só do disco.
    public static volatile bool Entrou;  // com o PIN aceito o disco é da Mesa
    public static void Aquece() {
        for (int vez = 0; vez < 5 && !Entrou; vez++) { LeTudo(); for (int i = 0; i < 40 && !Entrou; i++) Thread.Sleep(100); }
    }
    static void LeTudo() {
        IntPtr t;
        if (Mesa.Value.Length < 2) return;
        if (!LogonUserW("LocalService", "NT AUTHORITY", null, 5, 0, out t)) { Log("não aqueceu: " + new Win32Exception().Message); return; }
        var tempo = Stopwatch.StartNew();
        int lidos = 0;
        using (WindowsIdentity.Impersonate(t)) try {
            var pedaco = new byte[1 << 20];
            foreach (var nome in File.ReadAllLines(Path.Combine(Mesa.Value[1], @"config\aquece.txt"))) {
                if (nome.Length < 4 || nome[1] != ':' || Entrou || tempo.ElapsedMilliseconds > 60000) continue;
                try { using (var f = File.OpenRead(nome)) while (f.Read(pedaco, 0, pedaco.Length) > 0) { } lidos++; }
                catch (IOException) { } catch (UnauthorizedAccessException) { } catch (ArgumentException) { } catch (NotSupportedException) { }
            }
        } catch (IOException) { } catch (UnauthorizedAccessException) { }  // a Mesa ainda não fez a lista
        CloseHandle(t);
        Log("aqueceu " + lidos + " arquivos em " + tempo.ElapsedMilliseconds + " ms");
    }

    /// O monitor principal em miniatura, como o Windows está mostrando agora.
    public static string Retrato() {
        var m = Screen.PrimaryScreen.Bounds;
        using (var b = new Bitmap(96, 54)) {
            using (var g = Graphics.FromImage(b)) {
                IntPtr d = g.GetHdc(), tela = GetDC(IntPtr.Zero);
                SetStretchBltMode(d, 3);
                StretchBlt(d, 0, 0, b.Width, b.Height, tela, m.X, m.Y, m.Width, m.Height, 0x40CC0020);  // SRCCOPY e CAPTUREBLT
                ReleaseDC(IntPtr.Zero, tela);
                g.ReleaseHdc(d);
            }
            using (var s = new MemoryStream()) { b.Save(s, System.Drawing.Imaging.ImageFormat.Bmp); return Convert.ToBase64String(s.ToArray()); }
        }
    }

    /// A chegada está no ar e com som? (o nome quem cria é o fundo/chegada.cjs)
    public static bool TemChegada() {
        Mutex m;
        try { if (!Mutex.TryOpenExisting(@"Local\MesaChegada", out m)) return false; }
        catch (UnauthorizedAccessException) { return false; }  // outro programa com o mesmo nome
        m.Dispose();
        return true;
    }

    public static Trava Sessao(int id) {
        IntPtr p;
        int n;
        if (!WTSQuerySessionInformationW(IntPtr.Zero, id, 25, out p, out n)) return Trava.Livre;  // WTSSessionInfoEx
        try { return Marshal.PtrToStringUni(p + 86) == "" ? Trava.Ninguem : Marshal.ReadInt32(p, 16) == 0 ? Trava.Trancada : Trava.Livre; }
        finally { WTSFreeMemory(p); }
    }

    /// Quem está na tela agora é a área segura (a do PIN)?
    public static bool NaSegura() {
        var d = OpenInputDesktop(0, false, 1);
        var s = new StringBuilder(64);
        int n;
        GetUserObjectInformationW(d, 2, s, 128, out n);
        CloseDesktop(d);
        return s.ToString() == "Winlogon";
    }

    public static IntPtr Login() { return FindWindowW("LogonUI Logon Window", null); }
    public static void Toca(int vk) { keybd_event((byte)vk, 0, 0, IntPtr.Zero); keybd_event((byte)vk, 0, 2, IntPtr.Zero); }
    /// O teclado de manete do Windows (TabTip) está na tela? Ele fica por cima de tudo.
    public static bool TecladoDele() {
        var h = FindWindowW("IPTip_Main_Window", null);
        Lados r;
        return h != IntPtr.Zero && GetWindowRect(h, out r) && WindowFromPoint(new Point((r.x + r.x2) / 2, (r.y + r.y2) / 2)) == h;
    }
    public static void FechaTeclado() { PostMessageW(FindWindowW("IPTip_Main_Window", null), 0x112, (IntPtr)0xF060, IntPtr.Zero); }  // WM_SYSCOMMAND, SC_CLOSE

    /// Quais manetes estão ligadas, um bit cada. Perguntar por uma desligada é lento: só de vez em quando.
    public static int Ligadas() {
        int q = 0;
        Pad p;
        for (int i = 0; i < 4; i++) if (XInputGetState(i, out p) == 0) q |= 1 << i;
        return q;
    }
    public const int LT = 0x10000, RT = 0x20000;  // o XInput não dá os gatilhos como botão
    /// Os botões apertados nas manetes `quais`, como uma só: a mesma às vezes aparece duas vezes, de verdade e emulada.
    /// `antes`: os da última vez. O gatilho solta mais tarde do que aperta, senão parado no meio contaria várias vezes.
    public static int Manete(int quais, int antes) {
        int b = 0;
        Pad p;
        for (int i = 0; i < 4; i++) if ((quais >> i & 1) != 0 && XInputGetState(i, out p) == 0) {
            b |= p.botoes;
            if (p.lt > ((antes & LT) != 0 ? 60 : 130)) b |= LT;
            if (p.rt > ((antes & RT) != 0 ? 60 : 130)) b |= RT;
        }
        return b;
    }

    /// Quando mexeram no mouse ou no teclado pela última vez (só o quando, não o quê).
    public static int Mexeu() {
        var e = new Entrada { cb = 8 };
        GetLastInputInfo(ref e);
        return e.quando;
    }
}

/// As manetes lidas direto do aparelho (HID). Só o XInput não basta: com a tela do PIN na frente, o Windows às vezes responde "tudo
/// solto" pra todo mundo, sem avisar. Por aqui o botão chega sempre.
// shortcut: só o formato do controle de 360 e compatíveis (o do driver xusb22). Outro modelo fica com o XInput; aí ler com as HidP_*
static class Hid {
    [DllImport("cfgmgr32", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_Interface_ListW(ref Guid classe, string id, char[] nomes, int n, int f);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern IntPtr CreateFileW(string nome, uint acesso, int divide, IntPtr s, int modo, int f, IntPtr t);
    [DllImport("kernel32")] static extern bool ReadFile(IntPtr h, byte[] b, int n, out int lidos, IntPtr o);

    static readonly int[] BOTOES = { 0x1000, 0x2000, 0x4000, 0x8000, 0x100, 0x200, 0x20, 0x10, 0x40, 0x80 };  // na ordem do HID, os bits do XInput
    static readonly int[] LADOS = { 0, 1, 9, 8, 10, 2, 6, 4, 5 };  // solto, e a volta do direcional a partir de cima
    static readonly Dictionary<string, int> lendo = new Dictionary<string, int>();  // cada aparelho e o que está apertado nele

    public static string[] Ligadas() {
        var classe = new Guid("4D1E55B2-F16F-11CF-88CB-001111000030");  // GUID_DEVINTERFACE_HID
        var nomes = new char[65536];
        CM_Get_Device_Interface_ListW(ref classe, null, nomes, nomes.Length, 0);
        return Array.FindAll(new string(nomes).Split('\0'), n => n.IndexOf("&ig_", StringComparison.OrdinalIgnoreCase) > 0);  // IG_: manete de Xbox
    }

    /// Começa a ler as que chegaram, cada uma numa thread que fica parada até o próximo botão. Diz se há alguma.
    public static bool Procura() {
        var nomes = Ligadas();
        lock (lendo) foreach (var n in nomes) if (!lendo.ContainsKey(n)) {
            var nome = n;
            lendo[nome] = 0;
            new Thread(delegate () { Le(nome); }) { IsBackground = true, Priority = ThreadPriority.Highest }.Start();
        }
        return nomes.Length > 0;
    }

    public static int Apertados() { int b = 0; lock (lendo) foreach (var v in lendo.Values) b |= v; return b; }

    static void Le(string nome) {
        var h = CreateFileW(nome, 0x80000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
        var r = new byte[15];
        int n, b = 0;
        while (h != (IntPtr)(-1) && ReadFile(h, r, r.Length, out n, IntPtr.Zero)) {
            int antes = b, gatilho = BitConverter.ToUInt16(r, 9) - 0x8000, lado = r[12] >> 2 & 15;  // LT puxa pra cima, RT pra baixo
            b = lado < 9 ? LADOS[lado] : 0;
            for (int i = 0; i < 10; i++) if (((r[11] | r[12] << 8) >> i & 1) != 0) b |= BOTOES[i];
            if (gatilho > ((antes & Win.LT) != 0 ? 7700 : 16600)) b |= Win.LT;
            if (-gatilho > ((antes & Win.RT) != 0 ? 7700 : 16600)) b |= Win.RT;
            lock (lendo) lendo[nome] = b;
        }
        if (h != (IntPtr)(-1)) Win.CloseHandle(h);  // desligou
        lock (lendo) lendo.Remove(nome);
    }
}

class Servico : ServiceBase {
    IntPtr grupo;
    volatile bool parando;

    static void Main(string[] a) {
        if (a.Length > 0 && a[0] == "/vigia") Vigia.Roda();
        else Run(new Servico());
    }

    protected override void OnStart(string[] a) { new Thread(Cuida) { IsBackground = true }.Start(); }
    protected override void OnStop() {
        parando = true;
        Mata();
    }
    void Mata() { var g = Interlocked.Exchange(ref grupo, IntPtr.Zero); if (g != IntPtr.Zero) Win.CloseHandle(g); }

    void Cuida() {
        int quedas = 0;
        while (!parando) {
            int id = Win.WTSGetActiveConsoleSessionId();
            var tempo = Stopwatch.StartNew();
            if (id >= 0) try {
                var vigia = Win.AbreVigia(id, out grupo);
                while (!vigia.WaitForExit(2000) && Win.WTSGetActiveConsoleSessionId() == id) { }  // trocou de usuário: outro vigia, lá
            } catch (Exception e) { Win.Log("serviço: " + e.Message); }
            Mata();
            // no PC ligando, a área segura ainda está nascendo: insiste, cada vez com mais calma
            quedas = tempo.ElapsedMilliseconds < 3000 ? Math.Min(quedas + 1, 5) : 0;
            Thread.Sleep(quedas == 0 ? 50 : 100 << quedas);
        }
    }
}

/// O que a tela do Windows mostra, embaixo da nossa.
class Visto { public bool Campo; public string Nome = "", Erro; public int Bolinhas; public AutomationElement Onde; }

class Capa : Form {
    public Capa() {
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual;
        BackColor = Color.Black; ShowInTaskbar = false; TopMost = true;
        CreateHandle();  // pronta desde já: aparece na hora
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000080; return p; } }  // nunca pega o teclado
}

/// Segura o teclado enquanto a manete é usada: com ele na tela do Windows, ela abre o teclado de manete dele por cima da nossa.
class Punho : Form {
    public Action<int> Tecla;
    public Punho() { FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual; Bounds = new Rectangle(0, 0, 1, 1); ShowInTaskbar = false; Opacity = 0; }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80; return p; } }
    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x100 || m.Msg == 0x104) Tecla((int)m.WParam);
        base.WndProc(ref m);
    }
}

class Vigia : Form {
    readonly int sessao = Process.GetCurrentProcess().SessionId;
    readonly System.Windows.Forms.Timer relogio = new System.Windows.Forms.Timer { Interval = 1000 };
    readonly List<Capa> capas = new List<Capa>();
    readonly AutoResetEvent olha = new AutoResetEvent(false);
    readonly object fio = new object();
    readonly Punho punho = new Punho();
    IntPtr mao;  // a janela do punho
    volatile bool naManete, apagado;  // apagado: o monitor
    volatile int usou, espia;  // a manete, pela última vez; e quando olhar de novo quem está com o foco
    // O PIN da manete. A tela do Windows às vezes trava um instante, e nenhum toque pode se perder: quem lê os botões só muda o
    // `pin` e segue; quem escreve no campo (e confirma) é a thread que lê a tela de lá, e zera os dois quando o campo some
    volatile string pin = "", posto = "";
    volatile bool confirma, noTeclado;  // noTeclado: o último número veio do teclado de verdade
    readonly object escreve = new object();
    volatile Process tela;
    Thread leitor;
    volatile bool aberta, desistiu, pronta, enviou;
    bool ligando, chegou, comSom;  // sem ninguém na conta quando abriu; a chegada já foi aberta; e já toca por esta
    int aceito;  // quando o Windows aceitou o PIN
    volatile Visto visto = new Visto();
    volatile int vivo;
    volatile int contadas = -1;  // teclas de escrever apertadas, só o número; -1: não precisa (o Windows diz quantas bolinhas há)
    int abriu, passo, comCampo, mexeu, avisou, descobriu;  // Environment.TickCount de cada coisa
    string retrato;  // a tela quando um número entrou, pra conferir se ela mudou
    int tirado, contou, iguais;

    public static void Roda() {
        Win.SetProcessDpiAwarenessContext((IntPtr)(-4));
        Application.Run(new Vigia());
    }

    Vigia() {
        CreateHandle();
        Win.WTSRegisterSessionNotification(Handle, 0);
        var monitor = new Guid("6fe69556-704a-47a0-8f24-c28d936fda47");  // GUID_CONSOLE_DISPLAY_STATE
        Win.RegisterPowerSettingNotification(Handle, ref monitor, 0);
        foreach (var s in Screen.AllScreens) capas.Add(new Capa());
        mao = punho.Handle;
        // O teclado de verdade com a manete em uso. Os números entram pelo mesmo caminho dos dela: devolver o foco no meio perde tecla
        // (ao receber ele, o Windows seleciona tudo, e a segunda apaga a primeira)
        punho.Tecla = delegate (int vk) {
            if (!naManete || vk == 0xE8 || vk == 0x1B || (vk >= 0xC3 && vk <= 0xDA)) return;  // a do Pega, o Esc (o Passo vê) e as da manete
            int n = vk >= 0x60 ? vk - 0x60 : vk - 0x30;
            usou = Environment.TickCount;
            if (n >= 0 && n <= 9 && (ModifierKeys & Keys.Shift) == 0) Numero(n, true);
            else if (vk == 0x08) Apaga();
            else if (vk == 0x0D) Confirma();
            else ThreadPool.QueueUserWorkItem(delegate { Larga(vk >= 0x10 && vk <= 0x12 ? 0 : vk); });  // PIN com letra: aí é com a tela do Windows
        };
        Win.Log("vigia no ar, manetes ligadas: " + Hid.Ligadas().Length);
        try { File.Delete(Path.Combine(Win.Pasta, @"dados\passagem\agora.json")); }  // a da vez passada: o ângulo do disco conta quantos números tem o PIN
        catch (IOException) { }
        passo = Environment.TickCount;
        relogio.Tick += delegate { Passo(); };
        relogio.Start();
        Passo();
    }
    protected override void SetVisibleCore(bool v) { base.SetVisibleCore(false); }

    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x2B1 && (int)m.WParam == 7) Passo();  // WTS_SESSION_LOCK
        else if (m.Msg == 0x218 && (int)m.WParam == 0x8013) {  // o monitor apagou (0) ou acendeu
            int ligado = Marshal.ReadInt32(m.LParam, 20);
            apagado = ligado == 0;
            Manda("monitor", ligado.ToString());
        }
        base.WndProc(ref m);
    }

    void Passo() {
        int agora = Environment.TickCount;
        var t = Win.Sessao(sessao);
        if (agora - passo > 2500) vivo = comCampo = abriu = agora;  // o PC dormiu: ninguém está atrasado
        passo = agora;
        if (t != Trava.Livre && leitor == null) { leitor = new Thread(Le) { IsBackground = true }; leitor.Start(); }
        if (!aberta) {
            // sem ninguém na conta, o Windows pode estar atualizando ou desligando: só entra com o campo do PIN na tela
            if (t == Trava.Trancada || (t == Trava.Ninguem && visto.Campo)) Abre(agora, t);
            else if (t == Trava.Livre && leitor != null) Environment.Exit(0);  // entraram na conta antes da hora: outro vigia, limpo
            return;
        }
        if (t == Trava.Livre) {
            if (aceito == 0) {
                aceito = agora;
                Win.Entrou = true;
                Win.Log("PIN aceito");
                if (Win.NaSegura()) Manda("certo", ligando ? "1" : "");
            }
            if (ligando && !chegou && agora - aceito < 15000) chegou = Win.Chega(sessao);
            if (!Win.NaSegura()) {
                Win.Log("o Windows trocou de tela, " + (agora - aceito) + " ms depois");
                Manda("sai");
                Thread.Sleep(250);  // o som sai de leve
                Mata();
                Environment.Exit(0);
            }
        }
        if (desistiu) return;

        bool esc = Win.GetAsyncKeyState(0x1B) != 0;  // apertado agora, ou desde a última olhada
        if (Win.Mexeu() != mexeu) {
            mexeu = Win.Mexeu();
            olha.Set();
            if (pronta && agora - abriu > 1500 && agora - avisou > 400) { avisou = agora; Manda("mexeu"); }
        }
        if (contadas >= 0) for (int k = 8; k < 0xE3; k++) if ((Win.GetAsyncKeyState(k) & 1) != 0) {
            if (k == 8) contadas = Math.Max(0, contadas - 1);
            else if (k == 32 || (k >= 0x30 && k <= 0x5A) || (k >= 0x60 && k <= 0x6F) || k >= 0xBA) contadas++;
        }
        bool toca = pronta && Win.TemChegada();
        if (toca != comSom) Manda("chegada", (comSom = toca) ? "1" : "");

        if (pronta && descobriu == 0) descobriu = agora + 900;
        if (descobriu != 0 && agora - descobriu > 0) foreach (var c in capas) c.Hide();
        if (visto.Campo || visto.Erro != null || t == Trava.Livre) comCampo = agora;  // Livre aqui: PIN aceito, "Bem-vindo"
        if (t != Trava.Livre) ConfereImagem(agora);

        if (esc) Desiste("Esc");
        else if (tela == null || tela.HasExited) Desiste("a tela viva fechou");
        else if (agora - vivo > (pronta ? 6000 : 12000)) Desiste("a tela viva não respondeu");
        else if (agora - comCampo > (enviou ? 8000 : agora - abriu < 12000 ? 12000 : 2500)) Desiste("o Windows não está pedindo o PIN");
    }

    void Abre(int agora, Trava t) {
        aberta = true;
        ligando = t == Trava.Ninguem;
        relogio.Interval = 40;
        abriu = comCampo = vivo = agora;
        mexeu = Win.Mexeu();
        usou = agora - 60000;
        Win.GetAsyncKeyState(0x1B);  // esquece o Esc de antes de trancar
        punho.Show();
        new Thread(delegate () {
            try { Manete(); }
            catch (Exception e) { Win.Log("manete: " + e.Message); if (naManete) { naManete = false; Devolve(0); } }
        }) { IsBackground = true, Priority = ThreadPriority.Highest }.Start();  // toque curto não se perde com o PC ocupado
        if (t == Trava.Trancada) Cobre();  // no PC recém-ligado fica a do Windows até a nossa abrir
        Win.Log("abriu (" + t + "), na segura: " + Win.NaSegura());
        try {
            tela = Process.Start(new ProcessStartInfo(Path.Combine(Win.Pasta, @"electron\electron.exe"), "\"" + Win.Pasta.TrimEnd('\\') + "\"" + (ligando || Screen.AllScreens.Length == 1 ? " software" : "")) {  // o porquê está no main.cjs
                UseShellExecute = false, RedirectStandardInput = true, RedirectStandardOutput = true, WorkingDirectory = Win.Pasta });
        } catch (Win32Exception e) { Win.Log("electron: " + e.Message); return; }
        tela.OutputDataReceived += (s, e) => {
            if (e.Data != "viva") { if (!string.IsNullOrEmpty(e.Data)) Win.Log("tela: " + e.Data); return; }
            vivo = Environment.TickCount;
            if (pronta) return;
            pronta = true;
            if (ligando) new Thread(Win.Aquece) { IsBackground = true, Priority = ThreadPriority.Lowest }.Start();
            Win.Log("tela viva no ar em " + (vivo - abriu) + " ms, na segura: " + Win.NaSegura());
        };
        tela.BeginOutputReadLine();
    }

    void Cobre() {
        var telas = Screen.AllScreens;  // podem ter ligado ou desligado monitor desde que o vigia abriu
        while (capas.Count < telas.Length) capas.Add(new Capa());
        for (int i = 0; i < telas.Length; i++) { capas[i].Bounds = telas[i].Bounds; capas[i].Show(); capas[i].Update(); }
    }

    /// A imagem pode parar com a página viva e contando as teclas, e quem digita acha que o Windows travou. Cada número mexe o disco
    /// inteiro: se a tela segue igual meio segundo depois, duas vezes seguidas, a nossa sai da frente.
    void ConfereImagem(int agora) {
        int tem = visto.Bolinhas;
        if (retrato == null && tem > contou && !apagado && descobriu != 0 && agora - descobriu > 0) { retrato = Win.Retrato(); tirado = agora; }
        contou = tem;
        if (retrato == null || agora - tirado < 500) return;
        bool igual = Win.Retrato() == retrato;
        retrato = null;
        iguais = igual ? iguais + 1 : 0;
        if (iguais == 2) Desiste("a imagem parou");
    }

    /// Tira a nossa da frente: até destrancar, fica a do Windows.
    void Desiste(string porque) {
        desistiu = true;
        Win.Log("fica a do Windows: " + porque);
        foreach (var c in capas) c.Hide();
        Win.SetForegroundWindow(Win.Login());
        punho.Hide();
        Mata();
    }
    void Mata() { try { if (tela != null) tela.Kill(); } catch (InvalidOperationException) { } catch (Win32Exception) { } }

    /// Há quanto tempo ninguém mexe em nada, em ms.
    int Parado() { int agora = Environment.TickCount; return Math.Min(agora - mexeu, agora - usou); }

    void Manda(params string[] o) {
        if (tela == null) return;
        var b = Encoding.UTF8.GetBytes(string.Join("\t", o).Replace("\n", " ").Replace("\r", "") + "\n");
        try { lock (fio) { tela.StandardInput.BaseStream.Write(b, 0, b.Length); tela.StandardInput.BaseStream.Flush(); } }
        catch (IOException) { } catch (InvalidOperationException) { }
    }

    // ---- manete: um botão por número, os mesmos do teclado de manete do Windows; B ou ⧉ apaga, ☰ confirma

    /// De 1 a 0: direcional ↑ ← ↓ →, LT, RT, LB, RB, Y, X (a página mostra na mesma ordem).
    static readonly int[] NUMEROS = { 1, 4, 2, 8, Win.LT, Win.RT, 0x100, 0x200, 0x8000, 0x4000 };

    /// É o campo do PIN? Senha tem letra: aí a manete fica com o teclado do Windows.
    static bool DePin(Visto v) { return v.Onde != null && v.Nome.IndexOf("senha", StringComparison.OrdinalIgnoreCase) < 0; }

    void Poe(string novo) {
        var v = visto;
        try {
            if (v.Onde != null) ((ValuePattern)v.Onde.GetCurrentPattern(ValuePattern.Pattern)).SetValue(novo);
            posto = novo;
        } catch (ElementNotAvailableException) { } catch (InvalidOperationException) { } catch (COMException) { }
    }

    void Pega() {
        Win.Toca(0xE8);  // tecla que não faz nada: sem ela o Windows não deixa trocar quem está na frente
        mexeu = Win.Mexeu();  // e não é ninguém chegando
        Win.SetForegroundWindow(mao);
    }

    /// Devolve o teclado pra tela do Windows, com a tecla que chegou na nossa e era dela (0: nenhuma).
    void Devolve(int tecla) {
        Win.SetForegroundWindow(Win.Login());
        var v = visto;
        try { if (v.Onde != null) v.Onde.SetFocus(); }
        catch (ElementNotAvailableException) { } catch (InvalidOperationException) { } catch (COMException) { }
        if (tecla != 0) Win.Toca(tecla);
    }

    /// A manete parou: o foco volta pra tela do Windows, com a tecla que chegou aqui e é dela (0: nenhuma).
    void Larga(int tecla) {
        lock (escreve) {
            if (!naManete) return;
            naManete = false;
            Poe("");  // meio PIN não fica lá
        }
        Devolve(tecla);
        olha.Set();
        Manda("manete");
        Win.Log("manete: parou");
    }

    /// Mais um número. Foi da manete pro teclado, ou o contrário, no meio do PIN: começa de novo.
    void Numero(int n, bool teclado) {
        if (teclado != noTeclado) pin = "";
        noTeclado = teclado;
        pin += n;
        olha.Set();
    }
    void Apaga() {
        var p = pin;  // pode ser zerado no meio
        if (p != "") pin = p.Remove(p.Length - 1);
        olha.Set();
    }
    void Confirma() {
        if (pin == "") return;
        confirma = true;
        espia = Environment.TickCount + 700;  // o foco fica lá enquanto ele confere
        olha.Set();
    }

    void Manete() {
        const int MENU = 0x10, VIEW = 0x20, B = 0x2000;
        int quais = 0, procura = Environment.TickCount, antes = 0, lado = 0, firme = 0, contado = 0;
        bool tem = false;
        for (; !desistiu; Thread.Sleep(tem ? 10 : 50)) {
            int agora = Environment.TickCount;
            if (agora - procura >= 0) { procura = agora + 1000; quais = Win.Ligadas(); tem = Hid.Procura() || quais != 0; }
            int b = Win.Manete(quais, antes) | Hid.Apertados(), toque = b & ~antes, novos = toque & ~15;
            antes = b;
            // o direcional é mole e pega o lado vizinho por um instante: só conta uma direção sozinha e firme
            if ((b & 15) != lado) { lado = b & 15; firme = agora; }
            if (lado == 0) contado = 0;
            else if (lado != contado && (lado & lado - 1) == 0 && agora - firme >= 30) novos |= contado = lado;

            if (b != 0) usou = agora;
            else if (naManete && agora - usou > 12000) Larga(0);

            var v = visto;
            bool nossa = Win.GetForegroundWindow() == mao, dele = Win.TecladoDele();
            // Só um toque novo conta: botão preso (a manete debaixo da almofada) não tira o teclado de ninguém. Se o teclado do
            // Windows abriu (o toque chegou lá primeiro), ele sai, a não ser que o PIN já esteja no meio
            if (!naManete && pronta && DePin(v) && (dele ? v.Bolinhas == 0 : toque != 0)) {
                usou = espia = agora;
                pin = "";
                posto = null;  // limpa o que houver no campo
                noTeclado = false;
                naManete = true;
                Manda("manete", "1");
                Win.Log("manete: assumiu" + (dele ? ", o teclado do Windows já estava aberto" : ""));
                novos &= ~(B | VIEW | MENU);
                if (apagado) { novos = 0; contado = lado; }  // com o monitor apagado, o primeiro toque só acende
            }
            // enquanto ela é usada o foco é nosso, mesmo que a tela do Windows pegue de volta (errou o PIN) ou o teclado dele abra depois
            if (naManete && v.Campo && !confirma && (!nossa || dele) && agora - espia >= 0) {
                espia = agora + 400;
                if (nossa) Win.FechaTeclado();
                Pega();
            }
            if (!naManete || !v.Campo) continue;  // sem campo: conferindo, ou errou
            for (int i = 0; i < 10; i++) if ((novos & NUMEROS[i]) != 0) { Numero((i + 1) % 10, false); Manda("manete", "a"); }
            if ((novos & (B | VIEW)) != 0) { if (pin == "") Larga(0); else Apaga(); }
            if ((novos & MENU) != 0) Confirma();
        }
    }

    /// Lê a tela do Windows pela acessibilidade. Numa thread só dela: a resposta depende do processo de lá.
    void Le() {
        var quero = new CacheRequest();
        foreach (var p in new AutomationProperty[] { AutomationElement.NameProperty, AutomationElement.AutomationIdProperty, AutomationElement.IsPasswordProperty, AutomationElement.HasKeyboardFocusProperty, ValuePattern.ValueProperty }) quero.Add(p);
        var quem = new OrCondition(new PropertyCondition(AutomationElement.IsPasswordProperty, true),
            new PropertyCondition(AutomationElement.AutomationIdProperty, "DisplayMessageBody"), new PropertyCondition(AutomationElement.AutomationIdProperty, "OKButton"));
        string antes = "", queixa = "";
        bool soFoco = false;
        while (!desistiu) {
            lock (escreve) if (naManete && pin != posto) Poe(pin);
            if (confirma && pin == posto) {  // veio mais número enquanto escrevia: na próxima volta
                if (naManete && pin != "") { Devolve(0x0D); Thread.Sleep(40); }
                confirma = false;
            }
            var v = new Visto();
            AutomationElement ok = null, campo = null;
            int campos = 0;
            try {
                var h = Win.FindWindowW("LogonUI Logon Window", null);
                if (soFoco) {
                    var f = AutomationElement.FocusedElement;
                    v.Campo = f.Current.IsPassword;
                    v.Nome = f.Current.Name;
                    if (f.Current.ControlType == ControlType.Button && v.Nome == "OK") { ok = f; v.Erro = "Não deu certo. Tente de novo."; }
                    if (!v.Campo || contadas < 0) contadas = 0;
                    v.Bolinhas = contadas;
                } else if (h != IntPtr.Zero) using (quero.Activate()) foreach (AutomationElement e in AutomationElement.FromHandle(h).FindAll(TreeScope.Descendants, quem)) {
                    if (e.Cached.AutomationId == "OKButton") ok = e;
                    else if (e.Cached.IsPassword) { campo = e; campos++; }
                    else v.Erro = e.Cached.Name;
                }
                if (campos == 1) {  // mais de um é troca de senha: isso fica com a tela do Windows
                    v.Campo = true;
                    v.Onde = campo;
                    v.Nome = campo.Cached.Name;
                    v.Bolinhas = ("" + campo.GetCachedPropertyValue(ValuePattern.ValueProperty)).Length;
                    // é nele que se digita. Só vazio: ganhar o foco seleciona tudo, e a próxima tecla apagaria o que já está lá
                    if (aberta && !naManete && v.Bolinhas == 0 && !campo.Cached.HasKeyboardFocus) campo.SetFocus();
                }
                // sem texto não é erro: trancando, às vezes ela nasce com o aviso vazio, e o disco arranhava sozinho
                var agora = v.Campo ? "campo\t" + v.Nome + "\t" + v.Bolinhas : !string.IsNullOrEmpty(v.Erro) ? "erro\t" + v.Erro : "espera";
                if (agora != antes && tela != null) Manda((antes = agora).Split('\t'));
                visto = v;
                if (v.Campo) enviou = v.Bolinhas > 0; else pin = posto = "";
                // errou o PIN: o Windows mostra o aviso e espera um OK. O aviso já foi pra nossa tela, então volta pro campo
                if (ok != null && v.Erro != null) {
                    enviou = false;
                    if (aberta && Parado() < 10000) ((InvokePattern)ok.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
                }
            } catch (COMException e) {
                // REGDB_E_CLASSNOTREG: antes do primeiro login o Windows pode não listar a tela, só dizer quem está com o foco
                if (e.ErrorCode == unchecked((int)0x80040154) && !soFoco) { soFoco = true; Win.Log("lendo só pelo foco"); }
            } catch (Exception e) {  // a tela de lá mudou no meio da leitura: lê de novo
                if (!(e is ElementNotAvailableException || e is InvalidOperationException || e is System.TimeoutException) && e.Message != queixa) Win.Log("leitura: " + e.GetType().Name + " " + (queixa = e.Message));
            }
            olha.WaitOne(!aberta ? 250 : Parado() > 4000 ? 1000 : 40);
        }
    }
}
