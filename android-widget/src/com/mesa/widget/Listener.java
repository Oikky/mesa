package com.mesa.widget;

import android.content.ComponentName;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.media.MediaMetadata;
import android.os.BatteryManager;
import android.os.Handler;
import android.os.Looper;
import android.service.notification.NotificationListenerService;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;
import android.graphics.Bitmap;

/** Acesso a notificações só pra ver o que toca no tablet: redesenha o widget na hora e avisa a Mesa,
 *  que mostra no PC e devolve os botões apertados lá. */
public class Listener extends NotificationListenerService {
    final Handler h = new Handler(Looper.getMainLooper());
    final List<MediaController> watched = new ArrayList<>();
    final Runnable refresh = () -> Mesa.refresh(this);
    final MediaController.Callback cb = new MediaController.Callback() {
        @Override public void onPlaybackStateChanged(PlaybackState s) { later(); }
        @Override public void onMetadataChanged(MediaMetadata m) { later(); }
    };
    final MediaSessionManager.OnActiveSessionsChangedListener sessions = this::watch;

    void later() {
        h.removeCallbacks(refresh); h.postDelayed(refresh, 400);
        h.removeCallbacks(tick); h.postDelayed(tick, 400);
    }

    // conversa com a Mesa: a cada 2 s enquanto toca (e até 10 min depois de pausar, pro play do PC funcionar)
    final ExecutorService net = Executors.newSingleThreadExecutor();
    final Runnable tick = () -> net.execute(this::send);
    long lastPlaying;
    boolean wantArt, told;

    // baterias do tablet, da caneta e do fone pro PC, a cada 30 s
    final Runnable baterias = new Runnable() {
        @Override public void run() {
            net.execute(() -> {
                try {
                    String base = Mesa.base(Listener.this);
                    if (base.isEmpty()) return;
                    BatteryManager bm = getSystemService(BatteryManager.class);
                    List<Mesa.Ring> l = new ArrayList<>();
                    Mesa.headsets(Listener.this, l);
                    JSONArray a = new JSONArray().put(new JSONObject().put("icon", "tablet").put("name", "Tablet")
                            .put("pct", bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)).put("charging", bm.isCharging()));
                    for (Mesa.Ring r : l) a.put(new JSONObject().put("icon", r.icon == R.drawable.ic_pen ? "pencil" : r.icon == R.drawable.ic_earbuds ? "earbuds" : "headphones")
                            .put("name", r.name).put("pct", r.pct).put("dir", r.dir).put("lado", r.lado));
                    post(base + "/tablet", new JSONObject().put("aneis", a));
                } catch (Exception ignored) { /* PC fora do ar: tenta na próxima */ }
            });
            h.postDelayed(this, 30000);
        }
    };

    void send() {
        boolean again = false;
        try {
            String base = Mesa.base(this);
            if (base.isEmpty()) return;
            MediaController mc = Mesa.tabController(this);
            Mesa.St s = new Mesa.St();
            if (mc != null && mc.getMetadata() != null) Mesa.fromTab(this, s, mc, mc.getPlaybackState());
            long now = android.os.SystemClock.elapsedRealtime();
            if (s.playing) lastPlaying = now;
            again = !s.title.isEmpty() && lastPlaying > 0 && now - lastPlaying < 600000;
            if (!again && !told) return;  // nada pra contar e a Mesa já sabe
            JSONObject o = new JSONObject();
            if (again) {
                o.put("title", s.title).put("artist", s.artist).put("source", s.src).put("playing", s.playing)
                        .put("pos", s.pos).put("dur", s.dur);
                if (s.art != null) {
                    o.put("artKey", s.artKey);
                    if (wantArt) {
                        ByteArrayOutputStream jpg = new ByteArrayOutputStream();
                        s.art.compress(Bitmap.CompressFormat.JPEG, 85, jpg);
                        o.put("art", Base64.encodeToString(jpg.toByteArray(), Base64.NO_WRAP));
                    }
                }
            }
            JSONObject r = post(base + "/tablet", o);
            told = again;
            wantArt = r.optBoolean("falta");
            JSONArray cmd = r.optJSONArray("cmd");
            for (int i = 0; cmd != null && i < cmd.length(); i++) {
                String a = cmd.optString(i);
                h.post(() -> Mesa.tabCommand(this, a));
            }
        } catch (Exception ignored) { /* PC fora do ar: tenta na próxima */ }
        finally { if (again) { h.removeCallbacks(tick); h.postDelayed(tick, 2000); } }
    }

    static JSONObject post(String url, JSONObject body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(2500); c.setReadTimeout(4000); c.setRequestMethod("POST"); c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/json");
        try {
            try (OutputStream out = c.getOutputStream()) { out.write(body.toString().getBytes("UTF-8")); }
            ByteArrayOutputStream in = new ByteArrayOutputStream();
            byte[] b = new byte[4096]; int n;
            try (java.io.InputStream s = c.getInputStream()) { while ((n = s.read(b)) > 0) in.write(b, 0, n); }
            return new JSONObject(in.toString("UTF-8"));
        } finally { c.disconnect(); }
    }

    void watch(List<MediaController> l) {
        for (MediaController mc : watched) mc.unregisterCallback(cb);
        watched.clear();
        if (l != null) for (MediaController mc : l) { mc.registerCallback(cb, h); watched.add(mc); }
        later();
    }

    @Override public void onListenerConnected() {
        MediaSessionManager m = getSystemService(MediaSessionManager.class);
        ComponentName me = new ComponentName(this, Listener.class);
        m.addOnActiveSessionsChangedListener(sessions, me, h);
        watch(m.getActiveSessions(me));
        h.removeCallbacks(baterias);
        h.post(baterias);
    }

    @Override public void onListenerDisconnected() {
        getSystemService(MediaSessionManager.class).removeOnActiveSessionsChangedListener(sessions);
        watch(null);
        h.removeCallbacks(tick);
        h.removeCallbacks(baterias);
    }
}
