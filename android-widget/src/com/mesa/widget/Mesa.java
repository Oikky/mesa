package com.mesa.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.widget.RemoteViews;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/** Os 3 widgets compartilham tudo: busca o /widget da Mesa uma vez e desenha todos. */
public class Mesa extends AppWidgetProvider {
    // shortcut: endereço fixo do Tailscale deste notebook; pra outro PC, trocar aqui (ou virar configuração)
    static final String BASE = "https://baioz-note.tail79b93c.ts.net:10443";
    static final String WEBAPK = "org.chromium.webapk.a4ebc90c4b04426be_v2";
    static final String CMD = "com.mesa.widget.CMD";
    static final Class<?>[] ALL = {Player.class, Volume.class, Strip.class};
    static String artUrl;
    static Bitmap art;

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { run(c, null); }

    @Override public void onReceive(Context c, Intent i) {
        if (CMD.equals(i.getAction())) run(c, i.getStringExtra("a"));
        else super.onReceive(c, i);
    }

    void run(Context c, String a) {
        PendingResult pr = goAsync();
        Context app = c.getApplicationContext();
        new Thread(() -> {
            try { draw(app, fetch(a)); }
            catch (Exception e) { draw(app, null); }
            finally { schedule(app); pr.finish(); }
        }).start();
    }

    static byte[] get(String url, String method) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(4000); h.setReadTimeout(5000); h.setRequestMethod(method);
        try (InputStream in = h.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[8192]; int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
            return out.toByteArray();
        } finally { h.disconnect(); }
    }

    static JSONObject fetch(String a) throws Exception {
        JSONObject s = new JSONObject(new String(get(BASE + "/widget" + (a == null ? "" : "?a=" + a), a == null ? "GET" : "POST"), "UTF-8"));
        String u = s.optString("art", "");
        if (u.isEmpty() || "null".equals(u)) { artUrl = null; art = null; }
        else if (!u.equals(artUrl)) {
            byte[] b = get(BASE + u, "GET");
            Bitmap bm = BitmapFactory.decodeByteArray(b, 0, b.length);
            if (bm != null) {
                int side = Math.min(bm.getWidth(), bm.getHeight());  // corta quadrado (miniatura do YouTube é 16:9)
                bm = Bitmap.createBitmap(bm, (bm.getWidth() - side) / 2, (bm.getHeight() - side) / 2, side, side);
                art = Bitmap.createScaledBitmap(bm, 320, 320, true);
                artUrl = u;
            }
        }
        return s;
    }

    static PendingIntent cmd(Context c, String a, int code) {
        Intent i = new Intent(c, Player.class).setAction(CMD).putExtra("a", a);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent open(Context c) {
        Intent i = c.getPackageManager().getLaunchIntentForPackage(WEBAPK);
        if (i == null) i = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(BASE + "/"));
        return PendingIntent.getActivity(c, 99, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void draw(Context c, JSONObject s) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        boolean on = s != null, playing = on && s.optBoolean("playing");
        boolean mute = on && s.optBoolean("mute");
        int vol = on ? (int) Math.round(s.optDouble("vol", 0) * 100) : 0;
        String title = on ? s.optString("title") : "Mesa desligada";
        if (on && title.isEmpty()) title = "Nada tocando";
        String artist = on ? s.optString("artist") : "toque pra abrir";
        String src = on ? s.optString("source").toUpperCase() : "OFFLINE";
        String volTxt = on ? (mute ? "MUDO" : String.valueOf(vol)) : "--";
        for (Class<?> k : ALL) {
            int[] ids = m.getAppWidgetIds(new ComponentName(c, k));
            if (ids.length == 0) continue;
            RemoteViews v;
            if (k == Player.class) {
                v = new RemoteViews(c.getPackageName(), R.layout.w_player);
                v.setTextViewText(R.id.title, title);
                v.setTextViewText(R.id.artist, artist);
                v.setTextViewText(R.id.src, src + (playing ? " · TOCANDO" : on ? " · PAUSADO" : ""));
                v.setTextViewText(R.id.vol, on ? "VOL " + volTxt : "");
                v.setImageViewResource(R.id.btn_play, playing ? R.drawable.ic_pause : R.drawable.ic_play);
                v.setOnClickPendingIntent(R.id.btn_prev, cmd(c, "prev", 1));
                v.setOnClickPendingIntent(R.id.btn_play, cmd(c, "toggle", 2));
                v.setOnClickPendingIntent(R.id.btn_next, cmd(c, "next", 3));
                setArt(v);
            } else if (k == Volume.class) {
                v = new RemoteViews(c.getPackageName(), R.layout.w_volume);
                v.setTextViewText(R.id.vol, volTxt);
                v.setTextViewText(R.id.label, mute ? "MASTER · MUDO" : "MASTER");
                v.setTextViewText(R.id.out, on ? s.optString("out") : "Mesa desligada");
                v.setProgressBar(R.id.bar, 100, mute ? 0 : vol, false);
                v.setImageViewResource(R.id.led, on && !mute ? R.drawable.led_on : R.drawable.led_off);
                v.setImageViewResource(R.id.btn_mute, mute ? R.drawable.ic_mute : R.drawable.ic_vol);
                v.setOnClickPendingIntent(R.id.btn_down, cmd(c, "down", 4));
                v.setOnClickPendingIntent(R.id.btn_mute, cmd(c, "mute", 5));
                v.setOnClickPendingIntent(R.id.btn_up, cmd(c, "up", 6));
                v.setOnClickPendingIntent(R.id.btn_open, open(c));
            } else {
                v = new RemoteViews(c.getPackageName(), R.layout.w_strip);
                v.setTextViewText(R.id.title, title);
                v.setTextViewText(R.id.artist, artist.isEmpty() ? src : artist);
                v.setTextViewText(R.id.vol, volTxt.equals("MUDO") ? "×" : volTxt);
                v.setImageViewResource(R.id.btn_play, playing ? R.drawable.ic_pause : R.drawable.ic_play);
                v.setOnClickPendingIntent(R.id.btn_play, cmd(c, "toggle", 7));
                v.setOnClickPendingIntent(R.id.btn_next, cmd(c, "next", 8));
                v.setOnClickPendingIntent(R.id.btn_down, cmd(c, "down", 9));
                v.setOnClickPendingIntent(R.id.btn_up, cmd(c, "up", 10));
                setArt(v);
            }
            if (k != Volume.class)
                v.setImageViewResource(R.id.led, playing ? R.drawable.led_on : R.drawable.led_off);
            v.setOnClickPendingIntent(R.id.root, open(c));
            m.updateAppWidget(ids, v);
        }
    }

    static void setArt(RemoteViews v) {
        if (art != null) v.setImageViewBitmap(R.id.art, art);
        else v.setImageViewResource(R.id.art, R.drawable.ic_launcher);
    }

    /** Atualiza de novo em 15 s enquanto tiver widget; RTC (sem WAKEUP) não acorda o tablet de tela apagada. */
    static void schedule(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        boolean any = false;
        for (Class<?> k : ALL) any |= m.getAppWidgetIds(new ComponentName(c, k)).length > 0;
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 0, new Intent(c, Player.class).setAction(CMD),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (any) am.set(AlarmManager.RTC, System.currentTimeMillis() + 15000, pi);
        else am.cancel(pi);
    }
}
