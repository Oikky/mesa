package com.mesa.widget;

import android.app.WallpaperColors;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.wallpaper.WallpaperService;
import android.view.SurfaceHolder;
import java.io.File;

/**
 * Papel de parede: preto, com a capa da música bem desfocada atrás do widget e brilhos na cor dela
 * que flutuam devagar. O widget publica a cor e a capa (publish); aqui só desenha.
 */
public class Wall extends WallpaperService {
    static final long FADE = 1600;
    // topo do widget na tela inicial em px (deitado, 1ª linha da grade da ZUI); a largura vem do próprio widget
    // shortcut: se o widget mudar de linha, ajustar aqui
    static final int TOP = 182;

    /**
     * Onde o cartão fica na tela (px). A tela inicial da Mesa deixa arrastar e esticar ele (cardX/cardY/cardW);
     * sem isso, o lugar do widget do launcher (ww/wh) ou 81% da largura, centralizado no topo.
     */
    static android.graphics.Rect card(Context c, int sw, int sh) {
        SharedPreferences sp = c.getSharedPreferences("mesa", 0);
        int W = sp.getInt("cardW", 0), x, y;
        if (W > 0) { x = sp.getInt("cardX", 0); y = sp.getInt("cardY", TOP); }
        else {
            W = sp.getInt("ww", 0);
            int full = sp.getInt("wh", 0);
            if (W == 0) { W = Math.round(sw * .81f); full = W * 300 / 1168; }
            x = (sw - W) / 2; y = TOP + (full - Math.min(full, W * 300 / 1168)) / 2;
        }
        W = Math.min(W, sw);
        int H = W * 300 / 1168;
        // shortcut: posição guardada em px da tela deitada; em pé só é puxada pra dentro da tela
        x = Math.max(0, Math.min(x, sw - W)); y = Math.max(0, Math.min(y, sh - H));
        return new android.graphics.Rect(x, y, x + W, y + H);
    }

    /** O papel de parede ativo é este? (aí o desenho animado fica aqui e o widget vira só área de toque) */
    static boolean active(Context c) {
        android.app.WallpaperInfo i = android.app.WallpaperManager.getInstance(c).getWallpaperInfo();
        return i != null && i.getComponent().equals(new android.content.ComponentName(c, Wall.class));
    }

    /** Chamado pelo widget a cada atualização; só grava quando a capa ou a cor mudam. */
    /** Home liga com a gaveta de apps aberta (ela cobre o fundo). */
    static volatile boolean hold;

    static void publish(Context c, int color, Bitmap art, String key) {
        SharedPreferences p = c.getSharedPreferences("mesa", 0);
        String k = key == null ? "" : key;
        if (p.getInt("wallCor", 0) == color && k.equals(p.getString("wallKey", null))) return;
        File f = new File(c.getFilesDir(), "amb.png");
        if (art != null) Mesa.save(f, Bitmap.createScaledBitmap(art, 64, 64, true));
        else f.delete();
        p.edit().putInt("wallCor", color).putString("wallKey", k).putLong("wallV", System.currentTimeMillis()).apply();
    }

    @Override public Engine onCreateEngine() { return new E(); }

    class E extends Engine implements SharedPreferences.OnSharedPreferenceChangeListener {
        final Handler h = new Handler(Looper.getMainLooper());
        final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        // quadro a quadro no ritmo da tela (vsync), em vez de um timer de 33 ms que às vezes pula
        final android.view.Choreographer ch = android.view.Choreographer.getInstance();
        final android.view.Choreographer.FrameCallback vsync = t -> frame();
        final Runnable frame = this::frame;
        LinearGradient shade;
        float glow = 1;
        int w = 1, hh = 1, cor, prevCor;
        Bitmap amb, prevAmb;
        long changed;
        boolean visible;
        // estado da animação do cartão
        float slide = -1, angle, fade = 1;
        int cardCor;
        long last, modeSince;
        String mode = "";
        Thread poll;

        @Override public void onCreate(SurfaceHolder s) {
            getSharedPreferences("mesa", 0).registerOnSharedPreferenceChangeListener(this);
            load(false);
        }

        @Override public void onDestroy() {
            getSharedPreferences("mesa", 0).unregisterOnSharedPreferenceChangeListener(this);
            h.removeCallbacks(frame);
            ch.removeFrameCallback(vsync);
        }

        @Override public WallpaperColors onComputeColors() {
            return new WallpaperColors(Color.valueOf(Color.BLACK), null, null);  // não muda o tema do sistema a cada música
        }

        @Override public void onSharedPreferenceChanged(SharedPreferences sp, String key) {
            if ("wallV".equals(key)) h.post(() -> load(true));
            if ("optV".equals(key) || "cardV".equals(key)) h.post(() -> load(false));
        }

        @Override public void onSurfaceChanged(SurfaceHolder s, int f, int width, int height) {
            w = width; hh = height;
            shade = new LinearGradient(0, hh * .45f, 0, hh, 0, 0xB3000000, Shader.TileMode.CLAMP);
            load(false);
            frame();
        }

        @Override public void onVisibilityChanged(boolean v) {
            visible = v;
            h.removeCallbacks(frame);
            ch.removeFrameCallback(vsync);
            if (v) { last = 0; frame(); startPoll(); }
        }

        /** Com a tela inicial à vista, pergunta a cada 2 s o que toca (PC e tablet); some da tela, para. */
        void startPoll() {
            if (poll != null && poll.isAlive()) return;
            poll = new Thread(() -> {
                while (visible) {
                    try {
                        Mesa.update(getApplicationContext(), null, false);
                        Mesa.St st = Mesa.latest;
                        String k = st == null ? "" : st.idle + "|" + st.fromTab;
                        if (st != null && !k.equals(Mesa.drawnKey)) Mesa.draw(getApplicationContext(), st, Mesa.latestCor);
                    } catch (Exception e) { android.util.Log.e("Mesa", "poll", e); }
                    Mesa.sleep(2000);
                }
            }, "mesa-poll");
            poll.start();
        }

        void load(boolean fade) {
            SharedPreferences sp = getSharedPreferences("mesa", 0);
            prevCor = fade ? cor : sp.getInt("wallCor", 0xFFC4532F);
            prevAmb = fade ? amb : null;
            cor = sp.getInt("wallCor", 0xFFC4532F);
            glow = new float[]{.55f, 1, 1.45f}[Math.max(0, Math.min(2, Integer.parseInt(sp.getString("brilho", "1"))))];
            Bitmap art = BitmapFactory.decodeFile(new File(getFilesDir(), "amb.png").getPath());
            amb = ambient(art, cor, w, hh, Wall.card(Wall.this, w, hh));
            changed = fade ? SystemClock.uptimeMillis() : 0;
        }

        void frame() {
            h.removeCallbacks(frame);
            ch.removeFrameCallback(vsync);
            // gaveta aberta por cima: não disputa a thread com a rolagem; volta em até 200 ms
            if (hold) { if (visible) h.postDelayed(frame, 200); return; }
            SurfaceHolder s = getSurfaceHolder();
            Canvas cv = null;
            try {
                cv = s.lockHardwareCanvas();
                if (cv != null) paint(cv);
            } catch (Exception ignored) {
                /* superfície ainda não pronta */
            } finally { if (cv != null) s.unlockCanvasAndPost(cv); }
            if (visible) ch.postFrameCallback(vsync);
        }

        void paint(Canvas cv) {
            cv.drawColor(Color.BLACK);
            float t = (SystemClock.uptimeMillis() % 600000) / 1000f;
            float f = changed == 0 ? 1 : Math.min(1, (SystemClock.uptimeMillis() - changed) / (float) FADE);
            f = f * f * (3 - 2 * f);
            if (f < 1) layer(cv, prevAmb, prevCor, t, 1 - f);
            layer(cv, amb, cor, t, f);
            // escurece embaixo, onde ficam os ícones
            if (shade == null) shade = new LinearGradient(0, hh * .45f, 0, hh, 0, 0xB3000000, Shader.TileMode.CLAMP);
            p.setShader(shade);
            p.setAlpha(255);
            cv.drawRect(0, 0, w, hh, p);
            p.setShader(null);
            card(cv);
        }

        /** O widget de verdade, animado: vinil girando, barra andando, relógio vivo, pontos piscando. */
        void card(Canvas cv) {
            Mesa.St st = Mesa.latest;
            android.graphics.Rect r = Wall.card(Wall.this, w, hh);
            if (st == null || w < hh) return;
            long now = SystemClock.uptimeMillis();
            float dt = last == 0 ? 0 : Math.min(.1f, (now - last) / 1000f);
            last = now;
            String k = st.idle + "|" + st.fromTab + "|" + st.title;
            if (!k.equals(mode)) { if (mode.isEmpty() || st.idle != mode.startsWith("true")) fade = 0; mode = k; modeSince = now; }  // troca entre tocando e parado: aparece suave
            fade = Math.min(1, fade + dt * 2.5f);
            float target = st.playing ? 1 : 0;
            slide = slide < 0 ? target : slide + (target - slide) * Math.min(1, dt * 2.2f);
            angle = (angle + dt * 72 * slide) % 360;
            cardCor = cardCor == 0 ? Mesa.latestCor : Draw.mix(Mesa.latestCor, cardCor, Math.min(1, dt * 1.5f));
            int W = r.width(), H = r.height(), top = r.top, left = r.left;
            Mesa.St s = st.copy();
            if (s.playing) s.pos = Math.min(s.dur > 0 ? s.dur : Double.MAX_VALUE, s.pos + (SystemClock.elapsedRealtime() - Mesa.latestAt) / 1000.0);
            float t = now / 1000f;
            cv.save();
            cv.translate(left, top);
            if (fade < 1) cv.saveLayerAlpha(0, 0, W, H, (int) (255 * fade * fade * (3 - 2 * fade)));
            Draw d = new Draw(Wall.this, cv, W, H, cardCor);
            d.slide = slide; d.angle = angle;
            d.pulse = .5f + .5f * (float) Math.sin(t * Math.PI);
            d.colon = .5f + .5f * (float) Math.cos(t * Math.PI);
            float rt = Math.min(1, (now - modeSince) / 1200f);
            d.ringT = 1 - (1 - rt) * (1 - rt) * (1 - rt);
            d.render(s);
            if (fade < 1) cv.restore();
            cv.restore();
        }

        /** Capa desfocada respirando + dois brilhos que dão a volta devagar (nada fica parado). */
        void layer(Canvas cv, Bitmap a, int col, float t, float alpha) {
            double s1 = Math.sin(t * 2 * Math.PI / 23), c1 = Math.cos(t * 2 * Math.PI / 31), s2 = Math.sin(t * 2 * Math.PI / 41);
            if (a != null) {
                p.setAlpha((int) (255 * Math.min(1, alpha * glow * (.8f + .12f * (float) s1))));
                float dx = (float) (c1 * w * .015), dy = (float) (s2 * hh * .015);
                cv.drawBitmap(a, null, new RectF(-w * .04f + dx, -hh * .04f + dy, w * 1.04f + dx, hh * 1.04f + dy), p);
            }
            p.setAlpha(255);
            int a3 = Draw.mix(col, Color.BLACK, .30f);
            float gx = w * (.24f + .05f * (float) c1), gy = hh * (.22f + .06f * (float) s1);
            p.setShader(new RadialGradient(gx, gy, Math.max(w, hh) * .38f, Draw.alpha(col, Math.min(1, .20f * alpha * glow)), 0, Shader.TileMode.CLAMP));
            cv.drawRect(0, 0, w, hh, p);
            float hx = w * (.78f + .06f * (float) s2), hy = hh * (.8f + .05f * (float) c1);
            p.setShader(new RadialGradient(hx, hy, Math.max(w, hh) * .32f, Draw.alpha(a3, Math.min(1, .30f * alpha * glow)), 0, Shader.TileMode.CLAMP));
            cv.drawRect(0, 0, w, hh, p);
            p.setShader(null);
        }
    }

    /**
     * Fundo pequeno (1/16 da tela) com a capa onde fica a capa do widget e a cor no resto do cartão,
     * desfocado; esticado na tela vira o brilho em volta do widget (igual ao modo ambiente do YouTube).
     */
    static Bitmap ambient(Bitmap art, int col, int w, int h, android.graphics.Rect cr) {
        int sw = Math.max(8, w / 16), sh = Math.max(8, h / 16);
        Bitmap b = Bitmap.createBitmap(sw, sh, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(b);
        Paint p = new Paint(Paint.FILTER_BITMAP_FLAG);
        // posição do widget na tela inicial (deitado, largura toda: 9%–91% × 11%–42%); a capa esticada
        // embaixo do cartão inteiro vira um brilho com as várias cores dela (modo ambiente do YouTube)
        // um pouco maior que o cartão, pra vazar em volta
        float fx = sw / (float) w, fy = sh / (float) h, mx = cr.width() * .06f, my = cr.height() * .35f;
        RectF card = new RectF((cr.left - mx) * fx, (cr.top - my) * fy, (cr.right + mx) * fx, (cr.bottom + my) * fy);  // um pouco maior que o cartão, pra vazar em volta
        if (art != null) cv.drawBitmap(art, null, card, p);
        else { p.setColor(Draw.alpha(col, .5f)); cv.drawRect(card, p); }
        int r = Math.max(2, sw / 14);
        int[] px = new int[sw * sh];
        b.getPixels(px, 0, sw, 0, 0, sw, sh);
        for (int i = 0; i < 3; i++) { blur(px, sw, sh, r, true); blur(px, sw, sh, r, false); }
        b.setPixels(px, 0, sw, 0, 0, sw, sh);
        return b;
    }

    /** Desfoque de caixa numa direção (3 passadas ≈ gaussiano). */
    static void blur(int[] px, int w, int h, int r, boolean horiz) {
        int n = horiz ? w : h, lines = horiz ? h : w;
        int[] out = new int[n];
        for (int l = 0; l < lines; l++) {
            for (int i = 0; i < n; i++) {
                int a = 0, rr = 0, g = 0, bb = 0, cnt = 0;
                for (int k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) {
                    int c = px[horiz ? l * w + k : k * w + l];
                    a += c >>> 24; rr += (c >> 16) & 255; g += (c >> 8) & 255; bb += c & 255; cnt++;
                }
                out[i] = (a / cnt) << 24 | (rr / cnt) << 16 | (g / cnt) << 8 | bb / cnt;
            }
            for (int i = 0; i < n; i++) px[horiz ? l * w + i : i * w + l] = out[i];
        }
    }
}
