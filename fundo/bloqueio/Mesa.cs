// O protetor de tela que o Windows conhece: /s abre a tela de bloqueio viva (Electron) e espera ela fechar. Se ela não
// abrir, sai na hora, e o Windows pede o PIN do mesmo jeito. Compilado pelo "Bloqueio da Mesa.ps1", que troca o caminho.
using System;
using System.Diagnostics;

[assembly: System.Reflection.AssemblyTitle("Mesa")]
static class Mesa {
    const string Pasta = @"__FUNDO__";
    [STAThread]
    static int Main(string[] a) {
        string que = a.Length > 0 ? a[0].ToLowerInvariant() : "/s";
        if (!que.StartsWith("/s") && !que.StartsWith("-s")) return 0;  // configurar ou miniatura: nada
        try {
            var p = new ProcessStartInfo(Pasta + @"\node_modules\electron\dist\electron.exe", "\"" + Pasta + "\\bloqueio\"") { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Pasta };
            using (var e = Process.Start(p)) e.WaitForExit();
        } catch (Exception) { return 1; }
        return 0;
    }
}
