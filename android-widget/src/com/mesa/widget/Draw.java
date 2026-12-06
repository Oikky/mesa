package com.mesa.widget;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.SweepGradient;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;
import java.util.Calendar;
import java.util.Locale;

/** Desenha o widget igual ao rascunho web/widget.html (medidas em "u" = altura/300). */
class Draw {
    static Typeface grot, inter, interSemi, mono;
    static final String[] DAYS = {"dom", "seg", "ter", "qua", "qui", "sex", "sáb"};
    static final String[] MON = {"jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"};
    static final int GRAY = 0xFF8A9096, TEXT = 0xFFDCDEE0;

    final Context c;
    final int W, H, a1, a2, a3;
    final float u;
    final Canvas cv;
    // animação (o papel de parede mexe nisso a cada quadro; o widget usa os valores parados)
    float slide = -1, angle, pulse = 1, ringT = 1, colon = 1;
    static final android.util.SparseArray<Drawable> ICONS = new android.util.SparseArray<>();
    int[] buttons = new int[4];

    Draw(Context c, Canvas cv, int W, int H, int a2) {
        this.c = c; this.W = W; this.H = H; this.a2 = a2;
        a1 = mix(a2, Color.WHITE, .55f); a3 = mix(a2, Color.BLACK, .30f);
        u = H / 300f;
        this.cv = cv;
        if (grot == null) {
            grot = Typeface.createFromAsset(c.getAssets(), "grotesk.ttf");
            inter = Typeface.createFromAsset(c.getAssets(), "inter.ttf");
            interSemi = Typeface.createFromAsset(c.getAssets(), "inter-semi.ttf");
            mono = Typeface.createFromAsset(c.getAssets(), "mono.ttf");
        }
    }

    /** color-mix(a t, b): t de a e o resto de b. */
    static int mix(int a, int b, float t) {
        return Color.rgb((int) (Color.red(a) * t + Color.red(b) * (1 - t)), (int) (Color.green(a) * t + Color.green(b) * (1 - t)),
                (int) (Color.blue(a) * t + Color.blue(b) * (1 - t)));
    }

    static int alpha(int col, float a) { return (col & 0xFFFFFF) | ((int) (a * 255) << 24); }

    /** Cor da capa: média dos pixels mais saturados (igual ao tablet); sem capa, a última salva. */
    static int accent(Context c, Bitmap art) {
        android.content.SharedPreferences p = c.getSharedPreferences("mesa", 0);
        if (art == null) return p.getInt("cor", 0xFFC4532F);
        Bitmap s = Bitmap.createScaledBitmap(art, 24, 24, true);
        long r = 0, g = 0, b = 0, n = 0;
        for (int y = 0; y < 24; y++) for (int x = 0; x < 24; x++) {
            int px = s.getPixel(x, y), R = Color.red(px), G = Color.green(px), B = Color.blue(px);
            int mx = Math.max(R, Math.max(G, B)), mn = Math.min(R, Math.min(G, B));
            if (mx - mn > 50 && mx > 70) { r += R; g += G; b += B; n++; }
        }
        int col = n == 0 ? p.getInt("cor", 0xFFC4532F) : Color.rgb((int) (r / n), (int) (g / n), (int) (b / n));
        p.edit().putInt("cor", col).apply();
        return col;
    }

    Paint paint(Typeface tf, float size, int color) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        p.setTypeface(tf); p.setTextSize(size); p.setColor(color);
        return p;
    }

    void render(Mesa.St s) {
        cv.save();
        // cartão preto com o brilho da cor da capa
        Path clip = new Path();
        clip.addRoundRect(new RectF(0, 0, W, H), 28 * u, 28 * u, Path.Direction.CW);
        cv.clipPath(clip);
        cv.drawColor(0xFF020304);
        Paint g = new Paint(Paint.ANTI_ALIAS_FLAG);
        float gx = s.idle ? .18f : .22f;
        g.setShader(new RadialGradient(W * gx, H * .5f, W * .5f, alpha(a2, .26f), 0, Shader.TileMode.CLAMP));
        cv.drawRect(0, 0, W, H, g);
        g.setShader(new RadialGradient(W * .78f, H * .82f, W * .4f, alpha(a3, .34f), 0, Shader.TileMode.CLAMP));
        cv.drawRect(0, 0, W, H, g);
        if (s.idle) idle(s); else player(s);
        Paint edge = new Paint(Paint.ANTI_ALIAS_FLAG);
        edge.setStyle(Paint.Style.STROKE); edge.setStrokeWidth(Math.max(1, u)); edge.setColor(0x0DFFFFFF);
        cv.drawPath(clip, edge);
        cv.restore();
    }

    /** Texto com o degradê do relógio (a1 → a2 → escuro) e o brilho em volta. */
    void clock(String t, float x, float baseline, float size) {
        Paint p = paint(grot, size, Color.WHITE);
        p.setLetterSpacing(-.02f);
        Rect b = new Rect();
        p.getTextBounds("00", 0, 2, b);
        p.setShader(new LinearGradient(0, baseline + b.top, 0, baseline + b.bottom, new int[]{a1, a2, mix(a3, a2, .7f)},
                new float[]{0, .55f, 1}, Shader.TileMode.CLAMP));
        p.setShadowLayer(22 * u, 0, 0, alpha(a2, .38f));
        cv.drawText(t, x, baseline, p);
    }

    void icon(int res, float cx, float cy, float size, int color) {
        Drawable d = ICONS.get(res);
        if (d == null) { d = c.getDrawable(res).mutate(); ICONS.put(res, d); }
        d.setTint(color);
        d.setBounds((int) (cx - size / 2), (int) (cy - size / 2), (int) (cx + size / 2), (int) (cy + size / 2));
        d.draw(cv);
    }

    static String fmt(double s) {
        int t = (int) Math.max(0, s);
        return t / 60 + ":" + String.format(Locale.ROOT, "%02d", t % 60);
    }

    void player(Mesa.St s) {
        Calendar now = Calendar.getInstance();
        // vinil (atrás da capa): sai pra direita tocando
        float D = .88f * H, cy = H / 2f, left = (.093f + (.682f - .093f) * (slide < 0 ? (s.playing ? 1 : 0) : slide)) * H, cx = left + D / 2, rad = D / 2;
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(0x99000000); p.setShadowLayer(30 * u, 0, 12 * u, 0x99000000);
        cv.drawCircle(cx, cy, rad, p);
        p.clearShadowLayer(); p.setColor(0xFF0B0B0C);
        cv.drawCircle(cx, cy, rad, p);
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(.6f * u);
        for (float f = .42f; f < .97f; f += .028f) { p.setColor(f > .6f && f < .63f || f > .79f && f < .81f ? 0xFF050505 : 0x24FFFFFF); cv.drawCircle(cx, cy, rad * f, p); }
        p.setColor(0xFF1D1D1F); p.setStrokeWidth(u); cv.drawCircle(cx, cy, rad, p);
        p.setStyle(Paint.Style.FILL);
        p.setShader(new SweepGradient(cx, cy, new int[]{0, 0x24FFFFFF, 0, 0, 0x1AFFFFFF, 0, 0}, new float[]{0, .06f, .14f, .5f, .56f, .64f, 1}));
        cv.drawCircle(cx, cy, rad * .97f, p);
        p.setShader(null);
        // selo: a capa recortada num círculo, girada pelo tempo da música (no widget não dá pra animar)
        float lr = rad * .38f;
        if (s.art != null) {
            BitmapShader sh = new BitmapShader(s.art, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
            Matrix mx = new Matrix();
            float sc = 2 * lr / s.art.getWidth();
            mx.setScale(sc, sc); mx.postTranslate(cx - lr, cy - lr); mx.postRotate(slide < 0 ? (float) (s.pos * 72 % 360) : angle, cx, cy);
            sh.setLocalMatrix(mx);
            p.setShader(sh);
        } else p.setColor(a2);
        cv.drawCircle(cx, cy, lr, p);
        p.setShader(null);
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(2 * u); p.setColor(0xFFE9E2CF);
        cv.drawCircle(cx, cy, lr, p);
        p.setStyle(Paint.Style.FILL);
        cv.drawCircle(cx, cy, rad * .08f, p);
        p.setColor(0xFF020304); cv.drawCircle(cx, cy, rad * .025f, p);

        // capa sangrando à esquerda, com sombra no disco
        Paint sh = new Paint();
        sh.setShader(new LinearGradient(H, 0, H + 46 * u, 0, 0x80000000, 0, Shader.TileMode.CLAMP));
        cv.drawRect(H, 0, H + 46 * u, H, sh);
        RectF cover = new RectF(0, 0, H, H);
        if (s.art != null) cv.drawBitmap(s.art, null, cover, new Paint(Paint.FILTER_BITMAP_FLAG));
        else {
            Paint gp = new Paint();
            gp.setShader(new LinearGradient(0, 0, H, H, a2, a3, Shader.TileMode.CLAMP));
            cv.drawRect(cover, gp);
            icon(R.drawable.ic_headphones, H / 2f, H / 2f, 72 * u, alpha(Color.WHITE, .5f));
        }
        sh.setShader(new LinearGradient(H * .7f, 0, H, 0, 0, 0x59000000, Shader.TileMode.CLAMP));
        cv.drawRect(cover, sh);

        // relógio empilhado: HH, barra, tempos, MM
        float fs = 112 * u;
        Paint m = paint(grot, fs, 0);
        m.setLetterSpacing(-.02f);
        Rect b = new Rect();
        m.getTextBounds("00", 0, 2, b);
        float x0 = 1.55f * H + 40 * u, sw = m.measureText("00"), hb = b.height();
        float total = 2 * hb + 26 * u + 6 * u + 8 * u + 11 * u + 26 * u;
        float y = (H - total) / 2f;
        clock(String.format(Locale.ROOT, "%02d", now.get(Calendar.HOUR_OF_DAY)), x0, y - b.top, fs);
        y += hb + 26 * u;
        float bx0 = x0 + 4 * u, bx1 = x0 + sw - 4 * u, frac = s.dur > 0 ? (float) Math.min(1, s.pos / s.dur) : 0;
        Paint bar = new Paint(Paint.ANTI_ALIAS_FLAG);
        bar.setColor(0xFF1A2027);
        cv.drawRoundRect(bx0, y, bx1, y + 6 * u, 9 * u, 9 * u, bar);
        if (frac > 0) {
            bar.setShader(new LinearGradient(bx0, 0, bx1, 0, a1, a2, Shader.TileMode.CLAMP));
            bar.setShadowLayer(12 * u, 0, 0, a2);
            cv.drawRoundRect(bx0, y, bx0 + (bx1 - bx0) * frac, y + 6 * u, 9 * u, 9 * u, bar);
        }
        y += 6 * u + 8 * u;
        Paint tm = paint(mono, 11 * u, GRAY);
        tm.setLetterSpacing(.05f);
        cv.drawText(fmt(s.pos), bx0, y + 9 * u, tm);
        tm.setTextAlign(Paint.Align.RIGHT);
        cv.drawText(fmt(s.dur), bx1, y + 9 * u, tm);
        y += 11 * u + 26 * u;
        clock(String.format(Locale.ROOT, "%02d", now.get(Calendar.MINUTE)), x0, y - b.top, fs);

        // coluna: tag, música, artista e os 3 botões
        float sx = x0 + sw + 40 * u, tx = sx + 34 * u, tw = Math.max(40 * u, W - 34 * u - tx);
        Paint line = new Paint();
        line.setColor(0x12FFFFFF);
        cv.drawRect(sx, H * .17f, sx + Math.max(1, u), H * .83f, line);
        float btnC = 210 * u, bs = 58 * u;
        buttons = new int[]{(int) tx, (int) (btnC - bs / 2 - 6 * u), (int) (tx + tw), (int) (btnC + bs / 2 + 6 * u)};
        float col = tw / 3;
        icon(R.drawable.ic_prev, tx + col * .5f, btnC, 30 * u, 0xFFE4E6E8);
        icon(R.drawable.ic_next, tx + col * 2.5f, btnC, 30 * u, 0xFFE4E6E8);
        Paint pp = new Paint(Paint.ANTI_ALIAS_FLAG);
        pp.setColor(0xFFC4C7CB);
        cv.drawCircle(tx + col * 1.5f, btnC, bs / 2, pp);
        icon(s.playing ? R.drawable.ic_pause : R.drawable.ic_play, tx + col * 1.5f, btnC, 22 * u, 0xFF0A0D10);

        // texto de baixo pra cima, terminando 18u acima dos botões
        float yb = btnC - bs / 2 - 18 * u;
        TextPaint ap = new TextPaint(paint(inter, 15 * u, mix(a1, GRAY, .55f)));
        String artist = TextUtils.ellipsize(s.artist, ap, tw, TextUtils.TruncateAt.END).toString();
        if (!artist.isEmpty()) { cv.drawText(artist, tx, yb - 4 * u, ap); yb -= 15 * u * 1.4f + 6 * u; }
        TextPaint tp = new TextPaint(paint(interSemi, 30 * u, TEXT));
        String title = s.title.isEmpty() ? "Nada tocando" : s.title;
        StaticLayout tl = StaticLayout.Builder.obtain(title, 0, title.length(), tp, (int) tw).setMaxLines(2)
                .setEllipsize(TextUtils.TruncateAt.END).setLineSpacing(0, 1.0f).setIncludePad(false).setAlignment(Layout.Alignment.ALIGN_NORMAL).build();
        yb -= tl.getHeight();
        cv.save(); cv.translate(tx, yb); tl.draw(cv); cv.restore();
        yb -= 10 * u;
        Paint sp = paint(mono, 11 * u, GRAY);
        sp.setLetterSpacing(.14f);
        String src = ((s.src.isEmpty() ? "Mesa" : s.src) + " · " + (s.playing ? "tocando" : "pausado")).toUpperCase(new Locale("pt", "BR"));
        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        dot.setColor(s.playing ? alpha(Color.WHITE, .35f + .65f * pulse) : 0xFF3A3A3E);
        if (s.playing) dot.setShadowLayer(8 * u, 0, 0, alpha(Color.WHITE, pulse));
        cv.drawCircle(tx + 3 * u, yb - 4 * u, 3 * u, dot);
        cv.drawText(TextUtils.ellipsize(src, new TextPaint(sp), tw - 13 * u, TextUtils.TruncateAt.END).toString(), tx + 13 * u, yb, sp);
    }

    void idle(Mesa.St s) {
        Calendar now = Calendar.getInstance();
        float fs = 168 * u, pad = 56 * u;
        Paint m = paint(grot, fs, 0);
        Rect b = new Rect();
        m.getTextBounds("00", 0, 2, b);
        float block = b.height() + 26 * u + 13 * u, y = (H - block) / 2f;
        String hh = String.format(Locale.ROOT, "%02d", now.get(Calendar.HOUR_OF_DAY)), mm = String.format(Locale.ROOT, "%02d", now.get(Calendar.MINUTE));
        m.setLetterSpacing(-.02f);
        float xx = pad;
        clock(hh, xx, y - b.top, fs);
        xx += m.measureText(hh);
        cv.saveLayerAlpha(xx, 0, xx + m.measureText(":"), H, (int) (255 * (.35f + .65f * colon)));
        clock(":", xx, y - b.top, fs);
        cv.restore();
        clock(mm, xx + m.measureText(":"), y - b.top, fs);
        Paint dp = paint(mono, 13 * u, GRAY);
        dp.setLetterSpacing(.16f);
        cv.drawText((DAYS[now.get(Calendar.DAY_OF_WEEK) - 1] + " · " + now.get(Calendar.DAY_OF_MONTH) + " " + MON[now.get(Calendar.MONTH)])
                .toUpperCase(new Locale("pt", "BR")), pad + 6 * u, y + b.height() + 26 * u + 11 * u, dp);

        // anéis de bateria alinhados à direita, na cor do relógio
        int n = Math.min(5, s.rings.size());
        float rw = 128 * u, gap = 26 * u, x = W - pad - n * rw - (n - 1) * gap;
        float top = (H - (rw + 12 * u + 26 * u + 12 * u + 12 * u)) / 2f;
        for (int i = 0; i < n; i++, x += rw + gap) ring(s.rings.get(i), x, top, rw);
    }

    void ring(Mesa.Ring r, float x, float top, float rw) {
        float cx = x + rw / 2, cy = top + rw / 2, rad = rw * .44f, st = rw * .08f;
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(st);
        p.setColor(mix(a2, 0xFF121519, .14f));
        cv.drawCircle(cx, cy, rad, p);
        if (r.pct > 0) {
            p.setStrokeCap(Paint.Cap.ROUND);
            p.setShader(new LinearGradient(0, cy - rad, 0, cy + rad, a1, a2, Shader.TileMode.CLAMP));
            p.setShadowLayer(6 * u, 0, 0, alpha(a2, .55f));
            cv.drawArc(new RectF(cx - rad, cy - rad, cx + rad, cy + rad), -90, 3.6f * Math.min(100, r.pct) * ringT, false, p);
        }
        icon(r.icon, cx, cy, 38 * u, a1);
        if (r.charging) {
            Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
            bg.setColor(0xFF020304);
            float bx = x + rw - 6 * u - 15 * u, by = top + 6 * u + 15 * u;
            cv.drawCircle(bx, by, 15 * u, bg);
            icon(R.drawable.ic_bolt, bx, by, 16 * u, a1);
        }
        float ty = top + rw + 12 * u + 22 * u;
        Paint np = paint(grot, 26 * u, r.pct <= 20 && r.pct >= 0 ? Color.WHITE : TEXT);
        Paint pc = paint(grot, 15 * u, GRAY);
        String num = r.pct < 0 ? "—" : String.valueOf(r.pct);
        float w = np.measureText(num) + (r.pct < 0 ? 0 : pc.measureText("%") + u);
        cv.drawText(num, cx - w / 2, ty, np);
        if (r.pct >= 0) cv.drawText("%", cx - w / 2 + np.measureText(num) + u, ty, pc);
        TextPaint lp = new TextPaint(paint(mono, 10 * u, GRAY));
        lp.setLetterSpacing(.12f);
        lp.setTextAlign(Paint.Align.CENTER);
        cv.drawText(TextUtils.ellipsize(r.name.toUpperCase(new Locale("pt", "BR")), lp, rw, TextUtils.TruncateAt.END).toString(), cx, ty + 12 * u + 10 * u, lp);
    }
}
