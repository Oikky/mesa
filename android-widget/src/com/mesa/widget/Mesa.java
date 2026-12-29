package com.mesa.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.SystemClock;
import android.widget.RemoteViews;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Widget da tela inicial: o que toca no PC (Mesa) ou no próprio tablet, com o relógio do Clock;
 * nada tocando há 15 s vira relógio + anéis de bateria. Tudo desenhado num bitmap (Draw).
 */
public class Mesa extends AppWidgetProvider {
    /** Endereço da Mesa no PC (Ajustes, ou o botão "Configurar" da página /app do PC). Vazio: só o tablet. */
    static String base(Context c) { return c.getSharedPreferences("mesa", 0).getString("base", ""); }
    static final String CMD = "com.mesa.widget.CMD";
    static final long IDLE_AFTER = 15000;  // pausou: depois disso atualiza só de minuto em minuto

    /** O que o widget mostra. */
    static class St {
        boolean idle, playing, fromTab;
        String src = "", title = "", artist = "";
        double pos, dur;
        Bitmap art;
        String artKey;
        final List<Ring> rings = new ArrayList<>();

        St copy() {
            St s = new St();
            s.idle = idle; s.playing = playing; s.fromTab = fromTab; s.src = src; s.title = title; s.artist = artist;
            s.pos = pos; s.dur = dur; s.art = art; s.artKey = artKey; s.rings.addAll(rings);
            return s;
        }
    }

    static volatile String drawnKey = "";

    static class Ring {
        final int icon; final String name; final int pct; final boolean charging;
        int dir = -1;      // fone com os dois lados: pct é o esquerdo, este o direito (meia argola cada)
        String lado = "";  // fone com um lado só: "E" ou "D"
        Ring(int icon, String name, int pct, boolean charging) { this.icon = icon; this.name = name; this.pct = pct; this.charging = charging; }
    }

    static String pcArtUrl;
    static Bitmap pcArt;

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { run(c, null); }

    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { run(c, null); }

    @Override public void onReceive(Context c, Intent i) {
        if (CMD.equals(i.getAction())) run(c, i.getStringExtra("a"));
        else super.onReceive(c, i);
    }

    void run(Context c, String a) {
        PendingResult pr = goAsync();
        Context app = c.getApplicationContext();
        new Thread(() -> {
            try { update(app, a); }
            catch (Exception e) { android.util.Log.e("Mesa", "update", e); }
            finally { schedule(app); pr.finish(); }
        }).start();
    }

    static void update(Context c, String a) { update(c, a, true); }

    static synchronized void update(Context c, String a, boolean draw) {
        // comando: "t:" vai pro player do tablet, o resto pra Mesa no PC
        if (a != null && a.startsWith("t:")) { tabCommand(c, a.substring(2)); a = null; sleep(350); }
        JSONObject pc = null;
        try { pc = fetchPc(c, a); } catch (Exception ignored) { /* PC fora do ar: segue só com o tablet */ }
        MediaController tab = tabController(c);
        St s = build(c, pc, tab);
        int a2 = Draw.accent(c, s.art);
        Wall.publish(c, a2, s.art, s.art == null ? null : s.artKey);
        // PC e tablet separados, pros widgets que mostram um só (ou trocam arrastando)
        St p = new St(), t = new St();
        if (pc != null && !pc.optString("title").isEmpty()) fromPc(p, pc); else p.idle = true;
        if (tab != null && tab.getMetadata() != null) fromTab(c, t, tab, tab.getPlaybackState()); else t.idle = true;
        p.rings.addAll(s.rings); t.rings.addAll(s.rings);
        pcCor = p.art == null || p.art == s.art ? a2 : Draw.accent(c, p.art);
        tabCor = t.art == null || t.art == s.art ? a2 : Draw.accent(c, t.art);
        pcLatest = p; tabLatest = t; pcOnline = pc != null;
        latest = s; latestCor = a2; latestAt = SystemClock.elapsedRealtime();
        if (draw) draw(c, s, a2);
    }

    /** Último estado, pro papel de parede animar (posição da música conta a partir de latestAt). */
    static volatile St latest;
    static volatile int latestCor;
    static volatile long latestAt;
    static volatile St pcLatest, tabLatest;
    static volatile int pcCor, tabCor;
    static volatile boolean pcOnline;

    static St build(Context c, JSONObject pc, MediaController tab) {
        St s = new St();
        PlaybackState ts = tab == null ? null : tab.getPlaybackState();
        boolean tabPlaying = ts != null && ts.getState() == PlaybackState.STATE_PLAYING;
        boolean pcPlaying = pc != null && pc.optBoolean("playing");
        SharedPreferences p = c.getSharedPreferences("mesa", 0);
        long now = System.currentTimeMillis();
        if (pcPlaying || tabPlaying) p.edit().putLong("lastPlay", now).apply();
        // pausado continua aparecendo (dá pra dar play dali); tela parada só sem nada pra tocar
        boolean pcHas = pc != null && !pc.optString("title").isEmpty();
        if (pcPlaying || (!tabPlaying && pcHas)) fromPc(s, pc);
        else if (tabPlaying || (tab != null && tab.getMetadata() != null)) fromTab(c, s, tab, ts);
        else s.idle = true;

        BatteryManager bm = c.getSystemService(BatteryManager.class);
        if (pc != null) {
            JSONObject l = pc.optJSONObject("laptop");
            if (l != null) s.rings.add(new Ring(R.drawable.ic_laptop, "Notebook", l.optInt("pct"), l.optBoolean("charging")));
        }
        s.rings.add(new Ring(R.drawable.ic_tablet, "Tablet", bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY), bm.isCharging()));
        headsets(c, s.rings);
        JSONArray bt = pc == null ? null : pc.optJSONArray("bt");
        for (int i = 0; bt != null && i < bt.length(); i++) {
            JSONObject d = bt.optJSONObject(i);
            if (d == null) continue;
            Ring r = new Ring("earbuds".equals(d.optString("icon")) ? R.drawable.ic_earbuds : R.drawable.ic_headphones,
                    d.optString("name"), d.optInt("pct", -1), false);
            r.dir = d.optInt("dir", -1);
            r.lado = d.optString("lado");
            s.rings.add(r);
        }
        return s;
    }

    static void fromPc(St s, JSONObject pc) {
        s.playing = pc.optBoolean("playing");
        s.title = pc.optString("title");
        s.artist = pc.optString("artist");
        s.src = pc.optString("source", "Mesa");
        s.pos = pc.optDouble("pos", 0);
        s.dur = pc.optDouble("dur", 0);
        s.art = pcArt;
        s.artKey = pcArtUrl;
    }

    static void fromTab(Context c, St s, MediaController mc, PlaybackState ps) {
        MediaMetadata md = mc.getMetadata();
        s.fromTab = true;
        s.playing = ps != null && ps.getState() == PlaybackState.STATE_PLAYING;
        if (md != null) {
            CharSequence t = md.getText(MediaMetadata.METADATA_KEY_TITLE);
            if (t == null) t = md.getText(MediaMetadata.METADATA_KEY_DISPLAY_TITLE);
            CharSequence ar = md.getText(MediaMetadata.METADATA_KEY_ARTIST);
            if (ar == null) ar = md.getText(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE);
            s.title = t == null ? "" : t.toString();
            s.artist = ar == null ? "" : ar.toString();
            s.dur = md.getLong(MediaMetadata.METADATA_KEY_DURATION) / 1000.0;
            Bitmap b = md.getBitmap(MediaMetadata.METADATA_KEY_ART);
            if (b == null) b = md.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART);
            if (b == null) b = md.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON);
            s.art = b == null ? null : square(b);
            s.artKey = b == null ? null : mc.getPackageName() + "|" + s.title;
        }
        if (ps != null) {
            long p = ps.getPosition();
            if (s.playing) p += (long) ((SystemClock.elapsedRealtime() - ps.getLastPositionUpdateTime()) * ps.getPlaybackSpeed());
            s.pos = Math.max(0, p / 1000.0);
        }
        String app = mc.getPackageName();
        try { app = c.getPackageManager().getApplicationLabel(c.getPackageManager().getApplicationInfo(app, 0)).toString(); }
        catch (Exception ignored) { /* fica o nome do pacote */ }
        s.src = "Tablet · " + app;
    }

    /** Fones e caneta Bluetooth conectados no tablet, com bateria quando o aparelho informa. */
    static void headsets(Context c, List<Ring> out) {
        try {
            BluetoothManager bm = c.getSystemService(BluetoothManager.class);
            if (bm == null || bm.getAdapter() == null || !bm.getAdapter().isEnabled()) { Fone.fecha(); return; }
            boolean temFone = false;
            for (BluetoothDevice d : bm.getAdapter().getBondedDevices()) {
                BluetoothClass k = d.getBluetoothClass();
                int major = k == null ? -1 : k.getMajorDeviceClass();
                // fones (áudio) e a caneta (periférico BLE com serviço de bateria)
                if (major != BluetoothClass.Device.Major.AUDIO_VIDEO && major != BluetoothClass.Device.Major.PERIPHERAL) continue;
                // shortcut: isConnected/getBatteryLevel são API escondida (lista cinza); se um Android novo bloquear, some o anel do fone
                if (!(Boolean) BluetoothDevice.class.getMethod("isConnected").invoke(d)) continue;
                int lvl = (Integer) BluetoothDevice.class.getMethod("getBatteryLevel").invoke(d);
                boolean pen = major == BluetoothClass.Device.Major.PERIPHERAL;
                if (pen && lvl < 0) continue;  // teclado/mouse sem bateria informada: não ocupa anel
                String nm = d.getName() == null ? (pen ? "Caneta" : "Fone") : d.getName();
                if (pen && nm.toLowerCase(java.util.Locale.ROOT).contains("pen")) nm = "Caneta";
                temFone |= !pen;
                int[] l = pen ? null : Fone.lados(c, d);
                int e = l == null ? -1 : l[0], dir = l == null ? -1 : l[1];
                // quem informa os lados é fone sem fio: ganha o símbolo dos dois foninhos
                Ring r = new Ring(pen ? R.drawable.ic_pen : e >= 0 || dir >= 0 ? R.drawable.ic_earbuds : R.drawable.ic_headphones, nm, e >= 0 ? e : dir >= 0 ? dir : lvl, false);
                if (e >= 0 && dir >= 0) r.dir = dir;
                else if (e >= 0 || dir >= 0) r.lado = e >= 0 ? "E" : "D";
                out.add(r);
            }
            if (!temFone) Fone.fecha();
        } catch (Exception ignored) { /* sem permissão de Bluetooth: sem anel do fone */ }
    }

    static MediaController tabController(Context c) {
        try {
            MediaSessionManager m = c.getSystemService(MediaSessionManager.class);
            List<MediaController> l = m.getActiveSessions(new ComponentName(c, Listener.class));
            MediaController first = null;
            for (MediaController mc : l) {
                PlaybackState ps = mc.getPlaybackState();
                if (ps != null && ps.getState() == PlaybackState.STATE_PLAYING) return mc;
                if (first == null && mc.getMetadata() != null) first = mc;
            }
            return first;
        } catch (SecurityException e) { return null; }  // acesso a notificações não liberado
    }

    static void tabCommand(Context c, String a) {
        MediaController mc = tabController(c);
        if (mc == null) return;
        MediaController.TransportControls t = mc.getTransportControls();
        PlaybackState ps = mc.getPlaybackState();
        if ("toggle".equals(a)) { if (ps != null && ps.getState() == PlaybackState.STATE_PLAYING) t.pause(); else t.play(); }
        else if ("next".equals(a)) t.skipToNext();
        else if ("prev".equals(a)) t.skipToPrevious();
    }

    static byte[] get(String url, String method) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(2500); h.setReadTimeout(4000); h.setRequestMethod(method);
        try (InputStream in = h.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[8192]; int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
            return out.toByteArray();
        } finally { h.disconnect(); }
    }

    static JSONObject fetchPc(Context c, String a) throws Exception {
        String BASE = base(c);
        if (BASE.isEmpty()) return null;
        JSONObject s = new JSONObject(new String(get(BASE + "/widget" + (a == null ? "" : "?a=" + a), a == null ? "GET" : "POST"), "UTF-8"));
        String u = s.optString("art", ""), yt = s.optString("yt", "");
        if (yt.isEmpty() || "null".equals(yt)) yt = null;
        String key = yt != null ? "yt:" + yt : u;
        if (yt == null && (u.isEmpty() || "null".equals(u))) { pcArtUrl = null; pcArt = null; }
        else if (!key.equals(pcArtUrl)) {
            Bitmap bm = null;
            if (yt != null) {  // miniatura grande do YouTube (1280×720; sem ela, a de 480×360)
                for (String q : new String[]{"maxresdefault", "hqdefault"}) {
                    try { byte[] b = get("https://i.ytimg.com/vi/" + yt + "/" + q + ".jpg", "GET"); bm = BitmapFactory.decodeByteArray(b, 0, b.length); }
                    catch (Exception ignored) { /* tenta a próxima */ }
                    if (bm != null) break;
                }
            }
            if (bm == null && !u.isEmpty() && !"null".equals(u)) { byte[] b = get(BASE + u, "GET"); bm = BitmapFactory.decodeByteArray(b, 0, b.length); }
            if (bm != null) { pcArt = square(bm); pcArtUrl = key; }
        }
        c.getSharedPreferences("mesa", 0).edit().putInt("apk", s.optInt("apk")).apply();  // versão do app no PC
        return s;
    }

    /** Corta quadrado (miniatura do YouTube é 16:9) e limita a 640 px. */
    static Bitmap square(Bitmap bm) {
        // 4:3 do YouTube (hqdefault) tem faixas pretas em cima e embaixo: conta só o 16:9 do meio
        int h = bm.getWidth() * 3 == bm.getHeight() * 4 ? bm.getWidth() * 9 / 16 : bm.getHeight();
        int side = Math.min(bm.getWidth(), h);
        bm = Bitmap.createBitmap(bm, (bm.getWidth() - side) / 2, (bm.getHeight() - side) / 2, side, side);
        return side > 640 ? Bitmap.createScaledBitmap(bm, 640, 640, true) : bm;
    }

    static PendingIntent cmd(Context c, String a, int code) {
        Intent i = new Intent(c, Player.class).setAction(CMD).putExtra("a", a);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent open(Context c) {
        if (Tela.serve(c)) return PendingIntent.getActivity(c, 98, new Intent(c, Tela.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        // o app da Mesa instalado pelo Chrome (WebAPK) pega o próprio endereço; sem endereço, abre os Ajustes
        Intent i = base(c).isEmpty() ? new Intent(c, Ajustes.class)
                : new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(base(c) + "/")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        String pkg = base(c).isEmpty() ? null : webApk(c, i);
        if (pkg != null) i.setPackage(pkg);  // direto no app, sem passar pelo Chrome na frente
        return PendingIntent.getActivity(c, 99, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** O WebAPK (app da Mesa instalado pelo Chrome) que abre esse endereço, ou null. */
    static String webApk(Context c, Intent view) {
        android.content.pm.PackageManager pm = c.getPackageManager();
        for (android.content.pm.ResolveInfo r : pm.queryIntentActivities(
                new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
            String p = r.activityInfo.packageName;
            if (p.startsWith("org.chromium.webapk") && !pm.queryIntentActivities(new Intent(view).setPackage(p), 0).isEmpty()) return p;
        }
        return null;
    }

    static void draw(Context c, St s, int a2) {
        drawnKey = s.idle + "|" + s.fromTab;
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        float dens = c.getResources().getDisplayMetrics().density;
        boolean land = c.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        String pre = s.fromTab ? "t:" : "";
        for (int id : m.getAppWidgetIds(new ComponentName(c, Player.class))) {
            Bundle o = m.getAppWidgetOptions(id);
            int wdp = o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH : AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 1168);
            int hdp = o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 300);
            if (wdp <= 0 || hdp <= 0) { wdp = 1168; hdp = 300; }
            int W = Math.round(wdp * dens), full = Math.round(hdp * dens);
            int H = Math.min(full, W * 300 / 1168), off = (full - H) / 2;  // estreito demais: mantém a proporção do desenho (centralizado)
            c.getSharedPreferences("mesa", 0).edit().putInt("ww", W).putInt("wh", full).apply();
            Bitmap bmp = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888);
            Draw d = new Draw(c, new android.graphics.Canvas(bmp), W, H, a2);
            d.render(s);
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_player);
            v.setImageViewBitmap(R.id.img, bmp);
            v.setOnClickPendingIntent(R.id.root, open(c));
            if (s.idle) v.setViewVisibility(R.id.row, android.view.View.GONE);
            else {
                v.setViewVisibility(R.id.row, android.view.View.VISIBLE);
                int[] r = d.buttons;  // esquerda, topo, direita, base em px do bitmap
                v.setViewPadding(R.id.row, r[0], r[1] + off, W - r[2], full - off - r[3]);
                v.setOnClickPendingIntent(R.id.btn_prev, cmd(c, pre + "prev", 1));
                v.setOnClickPendingIntent(R.id.btn_play, cmd(c, pre + "toggle", 2));
                v.setOnClickPendingIntent(R.id.btn_next, cmd(c, pre + "next", 3));
            }
            m.updateAppWidget(id, v);
        }
    }

    /** Próxima atualização: na virada do minuto (relógio) ou em 15 s se estiver tocando (barra). RTC não acorda o tablet. */
    static void schedule(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        boolean any = m.getAppWidgetIds(new ComponentName(c, Player.class)).length > 0;
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 0, new Intent(c, Player.class).setAction(CMD),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (!any) { am.cancel(pi); return; }
        long now = System.currentTimeMillis(), minute = (now / 60000 + 1) * 60000 + 300;
        boolean playing = now - c.getSharedPreferences("mesa", 0).getLong("lastPlay", 0) < IDLE_AFTER + 5000;
        am.set(AlarmManager.RTC, playing ? Math.min(minute, now + 15000) : minute, pi);
    }

    static void refresh(Context c) { c.sendBroadcast(new Intent(c, Player.class).setAction(CMD)); }

    static void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); } }

    static void save(File f, Bitmap b) {
        try (FileOutputStream o = new FileOutputStream(f)) { b.compress(Bitmap.CompressFormat.PNG, 100, o); }
        catch (Exception ignored) { /* o fundo fica sem a capa */ }
    }
}
