// Le as notificacoes do Windows (as mesmas da central de notificacoes).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using Windows.Foundation;
using Windows.Storage.Streams;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;

static class Avisos {
  static UserNotificationListener ouvinte;
  static HashSet<uint> vistos; // null ate a primeira leitura: o que ja estava la nao aparece como novo
  static readonly HashSet<string> icones = new HashSet<string>();
  static readonly Dictionary<uint, string> donos = new Dictionary<uint, string>();
  static int tentar;
  public static bool Lendo { get { return ouvinte != null; } } // sem permissao de ler, o balao do Windows fica

  public static void Ler(Func<string, string> T, Action<string, string, bool> enviar) {
    if (ouvinte == null) {
      if (tentar-- > 0) return;
      tentar = 30;
      var o = UserNotificationListener.Current;
      if (o.RequestAccessAsync().Fim(20000) != UserNotificationListenerAccessStatus.Allowed) { enviar("avisos", "\"lista\":null", false); return; }
      ouvinte = o;
    }
    var todos = ouvinte.GetNotificationsAsync(NotificationKinds.Toast).Fim().OrderByDescending(x => x.CreationTime).ToList();
    var lista = new List<string>(); var novos = new List<string>();
    foreach (var n in todos.Take(40)) { // manda so 40; "vistos" guarda todos, senao um antigo que sobe na lista parece novo
      string app = "Windows", id = "", titulo = "", texto = "";
      try {
        app = n.AppInfo.DisplayInfo.DisplayName; id = n.AppInfo.AppUserModelId;
        if (icones.Add(id)) enviar("icone", "\"app\":" + T(id) + ",\"dados\":\"" + Icone(n) + "\"", true);
      } catch (Exception) { }
      try {
        var b = n.Notification.Visual.GetBinding(KnownNotificationBindings.ToastGeneric);
        if (b != null) { var t = b.GetTextElements().Select(x => x.Text).Where(x => !string.IsNullOrWhiteSpace(x)).ToList(); titulo = t.FirstOrDefault() ?? ""; texto = string.Join(" ", t.Skip(1)); }
      } catch (Exception) { }
      if (texto.Length > 300) texto = texto.Substring(0, 300) + "…";
      donos[n.Id] = id;
      string j = "{\"id\":" + n.Id + ",\"app\":" + T(app) + ",\"dono\":" + T(id) + ",\"titulo\":" + T(titulo) + ",\"texto\":" + T(texto) + ",\"hora\":" + (long)(n.CreationTime.UtcDateTime - new DateTime(1970, 1, 1)).TotalMilliseconds + "}";
      lista.Add(j);
      if (vistos != null && !vistos.Contains(n.Id)) novos.Add(j);
    }
    enviar("avisos", "\"lista\":[" + string.Join(",", lista) + "]", false);
    if (novos.Count > 0) enviar("chegou", "\"lista\":[" + string.Join(",", novos) + "]", true);
    vistos = new HashSet<uint>(todos.Select(x => x.Id));
  }

  static string Icone(UserNotification n) {
    try {
      using (var f = n.AppInfo.DisplayInfo.GetLogo(new Size(48, 48)).OpenReadAsync().Fim()) using (var e = new DataReader(f)) {
        if (f.Size == 0 || f.Size > 500000) return "";
        var o = e.LoadAsync((uint)f.Size); var d = new byte[Espera.Fim(o)]; e.ReadBytes(d); return Convert.ToBase64String(d);
      }
    } catch (Exception) { return ""; }
  }

  public static void Comando(string acao, uint[] ids) {
    if (ouvinte == null) return;
    // uma por uma: com o ClearNotifications do Windows o botao nao limpava
    if (acao == "limpar") { foreach (var n in ids) try { ouvinte.RemoveNotification(n); } catch (Exception) { } return; }
    uint id = ids[0]; string dono;
    if (acao == "abrir" && donos.TryGetValue(id, out dono) && dono != "") Process.Start("explorer.exe", "\"shell:AppsFolder\\" + dono.Replace("\"", "") + "\"").Dispose();
    ouvinte.RemoveNotification(id);
  }
}
