// A tela de bloqueio da Mesa por cima da do Windows: no Win+L, no "Bloquear" e ao ligar o PC. Um .exe com dois papéis:
//   serviço: mantém um vigia na área de trabalho segura (onde fica a tela do PIN, e só SYSTEM entra) de quem está no PC;
//   /vigia: trancou, cobre de preto na hora e abre a tela viva (main.cjs) por cima; destrancou, sai, e o serviço abre outro.
// Quem tranca e confere o PIN continua sendo o Windows: a tela dele fica embaixo, com o teclado. Daqui só se lê, pela
// acessibilidade, quantas bolinhas há no campo e a mensagem de erro. Qualquer falha tira a nossa da frente e fica a dele.
// Roda como SYSTEM: o "Bloqueio da Mesa.ps1" compila e instala em Program Files, onde programa comum não escreve.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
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
    [DllImport("user32")] static extern IntPtr OpenInputDesktop(uint f, bool herda, uint acesso);
    [DllImport("user32")] static extern bool CloseDesktop(IntPtr d);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool GetUserObjectInformationW(IntPtr h, int qual, StringBuilder s, int n, out int falta);
    [DllImport("user32")] static extern bool GetLastInputInfo(ref Entrada e);
    [DllImport("user32")] public static extern short GetAsyncKeyState(int vk);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string classe, string titulo);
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
        limites[17] = 0x20;  // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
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

    /// Quando mexeram no mouse ou no teclado pela última vez (só o quando, não o quê).
    public static int Mexeu() {
        var e = new Entrada { cb = 8 };
        GetLastInputInfo(ref e);
        return e.quando;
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
class Visto { public bool Campo; public string Nome = "", Erro; public int Bolinhas; }

class Capa : Form {
    public Capa() {
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual;
        BackColor = Color.Black; ShowInTaskbar = false; TopMost = true;
        CreateHandle();  // pronta desde já: aparece na hora
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000080; return p; } }  // nunca pega o teclado
}

class Vigia : Form {
    readonly int sessao = Process.GetCurrentProcess().SessionId;
    readonly System.Windows.Forms.Timer relogio = new System.Windows.Forms.Timer { Interval = 1000 };
    readonly List<Capa> capas = new List<Capa>();
    readonly AutoResetEvent olha = new AutoResetEvent(false);
    readonly object fio = new object();
    volatile Process tela;
    Thread leitor;
    volatile bool aberta, desistiu, pronta, enviou;
    volatile Visto visto = new Visto();
    volatile int vivo;
    volatile int contadas = -1;  // teclas de escrever apertadas, só o número; -1: não precisa (o Windows diz quantas bolinhas há)
    int abriu, passo, comCampo, mexeu, avisou, descobriu;  // Environment.TickCount de cada coisa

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
        passo = Environment.TickCount;
        relogio.Tick += delegate { Passo(); };
        relogio.Start();
        Passo();
    }
    protected override void SetVisibleCore(bool v) { base.SetVisibleCore(false); }

    protected override void WndProc(ref Message m) {
        if (m.Msg == 0x2B1 && (int)m.WParam == 7) Passo();  // WTS_SESSION_LOCK
        else if (m.Msg == 0x218 && (int)m.WParam == 0x8013) Manda("monitor", Marshal.ReadInt32(m.LParam, 20).ToString());  // apagou (0) ou acendeu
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
        if (t == Trava.Livre && !Win.NaSegura()) { Mata(); Environment.Exit(0); }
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
        if (pronta && descobriu == 0) descobriu = agora + 900;
        if (descobriu != 0 && agora - descobriu > 0) foreach (var c in capas) c.Hide();
        if (visto.Campo || visto.Erro != null || t == Trava.Livre) comCampo = agora;  // Livre aqui: PIN aceito, "Bem-vindo"

        if (esc) Desiste("Esc");
        else if (tela == null || tela.HasExited) Desiste("a tela viva fechou");
        else if (agora - vivo > (pronta ? 6000 : 12000)) Desiste("a tela viva não respondeu");
        else if (agora - comCampo > (enviou ? 8000 : agora - abriu < 12000 ? 12000 : 2500)) Desiste("o Windows não está pedindo o PIN");
    }

    void Abre(int agora, Trava t) {
        aberta = true;
        relogio.Interval = 40;
        abriu = comCampo = vivo = agora;
        mexeu = Win.Mexeu();
        Win.GetAsyncKeyState(0x1B);  // esquece o Esc de antes de trancar
        if (t == Trava.Trancada) Cobre();  // no PC recém-ligado fica a do Windows até a nossa abrir
        Win.Log("abriu (" + t + "), na segura: " + Win.NaSegura());
        try {
            tela = Process.Start(new ProcessStartInfo(Path.Combine(Win.Pasta, @"electron\electron.exe"), "\"" + Win.Pasta.TrimEnd('\\') + "\"") {
                UseShellExecute = false, RedirectStandardInput = true, RedirectStandardOutput = true, WorkingDirectory = Win.Pasta });
        } catch (Win32Exception e) { Win.Log("electron: " + e.Message); return; }
        tela.OutputDataReceived += (s, e) => {
            if (e.Data != "viva") { if (!string.IsNullOrEmpty(e.Data)) Win.Log("tela: " + e.Data); return; }
            vivo = Environment.TickCount;
            if (pronta) return;
            pronta = true;
            Win.Log("tela viva no ar em " + (vivo - abriu) + " ms, na segura: " + Win.NaSegura());
        };
        tela.BeginOutputReadLine();
    }

    void Cobre() {
        var telas = Screen.AllScreens;  // podem ter ligado ou desligado monitor desde que o vigia abriu
        while (capas.Count < telas.Length) capas.Add(new Capa());
        for (int i = 0; i < telas.Length; i++) { capas[i].Bounds = telas[i].Bounds; capas[i].Show(); capas[i].Update(); }
    }

    /// Tira a nossa da frente: até destrancar, fica a do Windows.
    void Desiste(string porque) {
        desistiu = true;
        Win.Log("fica a do Windows: " + porque);
        foreach (var c in capas) c.Hide();
        Mata();
    }
    void Mata() { try { if (tela != null) tela.Kill(); } catch (InvalidOperationException) { } catch (Win32Exception) { } }

    void Manda(params string[] o) {
        if (tela == null) return;
        var b = Encoding.UTF8.GetBytes(string.Join("\t", o).Replace("\n", " ").Replace("\r", "") + "\n");
        try { lock (fio) { tela.StandardInput.BaseStream.Write(b, 0, b.Length); tela.StandardInput.BaseStream.Flush(); } }
        catch (IOException) { } catch (InvalidOperationException) { }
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
                    v.Nome = campo.Cached.Name;
                    v.Bolinhas = ("" + campo.GetCachedPropertyValue(ValuePattern.ValueProperty)).Length;
                    if (aberta && !campo.Cached.HasKeyboardFocus) campo.SetFocus();  // é nele que se digita
                }
                var agora = v.Campo ? "campo\t" + v.Nome + "\t" + v.Bolinhas : v.Erro != null ? "erro\t" + v.Erro : "espera";
                if (agora != antes && tela != null) Manda((antes = agora).Split('\t'));
                visto = v;
                if (v.Campo) enviou = v.Bolinhas > 0;
                // errou o PIN: o Windows mostra o aviso e espera um OK. O aviso já foi pra nossa tela, então volta pro campo
                if (ok != null && v.Erro != null) {
                    enviou = false;
                    if (aberta && Environment.TickCount - mexeu < 10000) ((InvokePattern)ok.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
                }
            } catch (COMException e) {
                // REGDB_E_CLASSNOTREG: antes do primeiro login o Windows pode não listar a tela, só dizer quem está com o foco
                if (e.ErrorCode == unchecked((int)0x80040154) && !soFoco) { soFoco = true; Win.Log("lendo só pelo foco"); }
            } catch (Exception e) {  // a tela de lá mudou no meio da leitura: lê de novo
                if (!(e is ElementNotAvailableException || e is InvalidOperationException || e is System.TimeoutException) && e.Message != queixa) Win.Log("leitura: " + e.GetType().Name + " " + (queixa = e.Message));
            }
            olha.WaitOne(!aberta ? 250 : Environment.TickCount - mexeu > 4000 ? 1000 : 40);
        }
    }
}
