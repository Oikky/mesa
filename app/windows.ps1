# Conversa com o Windows: diz qual musica esta tocando e se ha janela maximizada.
# Escreve uma linha JSON por novidade; recebe comandos (tocar, proxima, anterior, ir N) pela entrada.
$ErrorActionPreference = 'Stop'
$saida = New-Object IO.StreamWriter([Console]::OpenStandardOutput(), (New-Object Text.UTF8Encoding($false)))
$saida.AutoFlush = $true
$entrada = New-Object IO.StreamReader([Console]::OpenStandardInput())
function Enviar($o) { $saida.WriteLine(($o | ConvertTo-Json -Compress)) }

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
$lerFluxo = [System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
function Esperar($op, $tipo) {
  $t = $asTask.MakeGenericMethod($tipo).Invoke($null, @($op))
  if (-not $t.Wait(3000)) { throw 'tempo esgotado' }
  $t.Result
}
$Ger = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$Prop = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$Fluxo = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]

Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class Janela {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  [StructLayout(LayoutKind.Sequential)] public struct MI { public int cb; public R m, w; public uint f; }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MI i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  static string ultimo = "livre";
  // livre | maximizada | telacheia, olhando so o monitor principal
  public static string Estado() {
    IntPtr h = GetForegroundWindow(); if (h == IntPtr.Zero) return ultimo;
    var c = new StringBuilder(80); GetClassName(h, c, 80); string n = c.ToString();
    var i = new MI(); i.cb = Marshal.SizeOf(typeof(MI)); GetMonitorInfo(MonitorFromWindow(h, 2), ref i);
    if ((i.f & 1) == 0) return ultimo;
    if (n == "Progman" || n == "WorkerW") return ultimo = "livre";
    R r; GetWindowRect(h, out r);
    bool cobre = r.L <= i.m.L && r.T <= i.m.T && r.Rt >= i.m.Rt && r.B >= i.m.B;
    bool borda = (GetWindowLong(h, -16) & 0xC00000) == 0xC00000;
    if (cobre && !borda && n != "Windows.UI.Core.CoreWindow") return ultimo = "telacheia";
    return ultimo = IsZoomed(h) ? "maximizada" : "livre";
  }
}
'@
[void][Janela]::SetProcessDPIAware()

$ger = Esperar ($Ger::RequestAsync()) $Ger
$lendo = $entrada.ReadLineAsync()
$janela = ''; $faixa = ''; $capa = ''; $tentativas = 0; $volta = 0
while ($true) {
  if ($lendo.IsCompleted) {
    $cmd = $lendo.Result
    if ($null -eq $cmd) { exit }
    $lendo = $entrada.ReadLineAsync()
    try {
      $s = $ger.GetCurrentSession()
      if ($s) {
        if ($cmd -eq 'tocar') { [void]$s.TryTogglePlayPauseAsync() }
        elseif ($cmd -eq 'proxima') { [void]$s.TrySkipNextAsync() }
        elseif ($cmd -eq 'anterior') { [void]$s.TrySkipPreviousAsync() }
        elseif ($cmd -match '^ir (\d+)$') { [void]$s.TryChangePlaybackPositionAsync([long]$Matches[1] * 10000000) }
      }
    } catch { }
    $volta = 2
  }
  try { $j = [Janela]::Estado(); if ($j -ne $janela) { $janela = $j; Enviar @{ tipo = 'janela'; estado = $j } } } catch { }

  if ($volta % 4 -eq 0) {
    try {
      $s = $ger.GetCurrentSession()
      if (-not $s) {
        if ($faixa -ne '-') { $faixa = '-'; $capa = ''; Enviar @{ tipo = 'musica'; nada = $true } }
      } else {
        $p = Esperar ($s.TryGetMediaPropertiesAsync()) $Prop
        $tl = $s.GetTimelineProperties()
        $toca = "$($s.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing'
        $pos = $tl.Position.TotalSeconds
        if ($toca -and $tl.LastUpdatedTime.Year -gt 2000) { $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds }
        $dur = $tl.EndTime.TotalSeconds
        if ($dur -gt 0) { $pos = [Math]::Min($pos, $dur) }
        $id = "$($p.Title)|$($p.Artist)"
        if ($id -ne $faixa) { $faixa = $id; $capa = ''; $tentativas = 5; Enviar @{ tipo = 'capa'; dados = '' } }
        Enviar @{ tipo = 'musica'; titulo = "$($p.Title)"; artista = "$($p.Artist)"; tocando = $toca; pos = [Math]::Round($pos, 1); dur = [Math]::Round($dur, 1) }
        # a capa costuma chegar um pouco depois do titulo
        if ($tentativas -gt 0) {
          $tentativas--
          if ($p.Thumbnail) {
            $f = Esperar ($p.Thumbnail.OpenReadAsync()) $Fluxo
            $net = $lerFluxo.Invoke($null, @($f))
            $mem = New-Object IO.MemoryStream; $net.CopyTo($mem); $net.Dispose()
            $b = [Convert]::ToBase64String($mem.ToArray())
            if ($b -and $b -ne $capa) { $capa = $b; Enviar @{ tipo = 'capa'; dados = $b; app = "$($s.SourceAppUserModelId)" } }
          }
        }
      }
    } catch { }
  }
  $volta++
  Start-Sleep -Milliseconds 250
}
