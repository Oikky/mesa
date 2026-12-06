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

    /** Chamado pelo widget a cada atualização; só grava quando a capa ou a cor mudam. */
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
        final Runnable frame = this::frame;
        int w = 1, hh = 1, cor, prevCor;
        Bitmap amb, prevAmb;
        long changed;
        boolean visible;

        @Override public void onCreate(SurfaceHolder s) {
            getSharedPreferences("mesa", 0).registerOnSharedPreferenceChangeListener(this);
            load(false);
        }

        @Override public void onDestroy() {
            getSharedPreferences("mesa", 0).unregisterOnSharedPreferenceChangeListener(this);
            h.removeCallbacks(frame);
        }

        @Override public WallpaperColors onComputeColors() {
            return new WallpaperColors(Color.valueOf(Color.BLACK), null, null);  // não muda o tema do sistema a cada música
        }

        @Override public void onSharedPreferenceChanged(SharedPreferences sp, String key) {
            if ("wallV".equals(key)) h.post(() -> load(true));
        }

        @Override public void onSurfaceChanged(SurfaceHolder s, int f, int width, int height) {
            w = width; hh = height;
            load(false);
            frame();
        }

        @Override public void onVisibilityChanged(boolean v) {
            visible = v;
            h.removeCallbacks(frame);
            if (v) frame();
        }

        void load(boolean fade) {
            SharedPreferences sp = getSharedPreferences("mesa", 0);
            prevCor = fade ? cor : sp.getInt("wallCor", 0xFFC4532F);
            prevAmb = fade ? amb : null;
            cor = sp.getInt("wallCor", 0xFFC4532F);
            Bitmap art = BitmapFactory.decodeFile(new File(getFilesDir(), "amb.png").getPath());
            amb = ambient(art, cor, w, hh);
            changed = fade ? SystemClock.uptimeMillis() : 0;
        }

        void frame() {
            h.removeCallbacks(frame);
            SurfaceHolder s = getSurfaceHolder();
            Canvas cv = null;
            try {
                cv = s.lockHardwareCanvas();
                if (cv != null) paint(cv);
            } catch (Exception ignored) {
                /* superfície ainda não pronta */
            } finally { if (cv != null) s.unlockCanvasAndPost(cv); }
            if (visible) h.postDelayed(frame, 33);
        }

        void paint(Canvas cv) {
            cv.drawColor(Color.BLACK);
            float t = (SystemClock.uptimeMillis() % 600000) / 1000f;
            float f = changed == 0 ? 1 : Math.min(1, (SystemClock.uptimeMillis() - changed) / (float) FADE);
            f = f * f * (3 - 2 * f);
            if (f < 1) layer(cv, prevAmb, prevCor, t, 1 - f);
            layer(cv, amb, cor, t, f);
            // escurece embaixo, onde ficam os ícones
            p.setShader(new LinearGradient(0, hh * .45f, 0, hh, 0, 0xB3000000, Shader.TileMode.CLAMP));
            p.setAlpha(255);
            cv.drawRect(0, 0, w, hh, p);
            p.setShader(null);
        }

        /** Capa desfocada respirando + dois brilhos que dão a volta devagar (nada fica parado). */
        void layer(Canvas cv, Bitmap a, int col, float t, float alpha) {
            double s1 = Math.sin(t * 2 * Math.PI / 23), c1 = Math.cos(t * 2 * Math.PI / 31), s2 = Math.sin(t * 2 * Math.PI / 41);
            if (a != null) {
                p.setAlpha((int) (255 * alpha * (.8f + .12f * (float) s1)));
                float dx = (float) (c1 * w * .015), dy = (float) (s2 * hh * .015);
                cv.drawBitmap(a, null, new RectF(-w * .04f + dx, -hh * .04f + dy, w * 1.04f + dx, hh * 1.04f + dy), p);
            }
            p.setAlpha(255);
            int a3 = Draw.mix(col, Color.BLACK, .30f);
            float gx = w * (.24f + .05f * (float) c1), gy = hh * (.22f + .06f * (float) s1);
            p.setShader(new RadialGradient(gx, gy, Math.max(w, hh) * .38f, Draw.alpha(col, .20f * alpha), 0, Shader.TileMode.CLAMP));
            cv.drawRect(0, 0, w, hh, p);
            float hx = w * (.78f + .06f * (float) s2), hy = hh * (.8f + .05f * (float) c1);
            p.setShader(new RadialGradient(hx, hy, Math.max(w, hh) * .32f, Draw.alpha(a3, .30f * alpha), 0, Shader.TileMode.CLAMP));
            cv.drawRect(0, 0, w, hh, p);
            p.setShader(null);
        }
    }

    /**
     * Fundo pequeno (1/16 da tela) com a capa onde fica a capa do widget e a cor no resto do cartão,
     * desfocado; esticado na tela vira o brilho em volta do widget (igual ao modo ambiente do YouTube).
     */
    static Bitmap ambient(Bitmap art, int col, int w, int h) {
        int sw = Math.max(8, w / 16), sh = Math.max(8, h / 16);
        Bitmap b = Bitmap.createBitmap(sw, sh, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(b);
        Paint p = new Paint(Paint.FILTER_BITMAP_FLAG);
        // posição do widget na tela inicial (deitado, largura toda: 9%–91% × 11%–42%); a capa esticada
        // embaixo do cartão inteiro vira um brilho com as várias cores dela (modo ambiente do YouTube)
        RectF card = new RectF(sw * .04f, sh * .02f, sw * .96f, sh * .56f);  // um pouco maior que o cartão, pra vazar em volta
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
