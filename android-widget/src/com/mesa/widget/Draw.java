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
    // título diagramado por texto/largura (vários cartões na tela ao mesmo tempo, redesenhando 60×/s)
    static final java.util.Map<String, StaticLayout> TL = new java.util.concurrent.ConcurrentHashMap<>();
    // escolhas dos Ajustes
    final boolean corClock, vinil, vidro, aneis;

    Draw(Context c, Canvas cv, int W, int H, int a2) {
        this.c = c; this.W = W; this.H = H; this.a2 = a2;
        a1 = mix(a2, Color.WHITE, .55f); a3 = mix(a2, Color.BLACK, .30f);
        u = H / 300f;
        this.cv = cv;
        android.content.SharedPreferences o = c.getSharedPreferences("mesa", 0);
        corClock = "cor".equals(o.getString("relogio", "branco"));
        vidro = !"limpo".equals(o.getString("cartao", "vidro"));
        vinil = o.getBoolean("vinil", true);
        aneis = o.getBoolean("aneis", true);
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
        // capa sem cor (preto e branco): cinza claro, em vez de ficar com a cor da música anterior
        int col = n < 8 ? 0xFFB9BCC0 : Color.rgb((int) (r / n), (int) (g / n), (int) (b / n));
        p.edit().putInt("cor", col).apply();
        return col;
    }

    Paint paint(Typeface tf, float size, int color) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        p.setTypeface(tf); p.setTextSize(size); p.setColor(color);
        return p;
    }

    static final int W62 = 0x9EFFFFFF, W55 = 0x8CFFFFFF, W18 = 0x2EFFFFFF;

    /** Cartão de vidro (estilo widget da Apple): translúcido, borda com brilho na quina e sombra embaixo. */
    void render(Mesa.St s) { glass(() -> body(s)); }

    /** Só o conteúdo, sem o vidro (o cartão que troca arrastando desenha dois lado a lado num vidro só). */
    void body(Mesa.St s) { if (s.idle) idle(s); else player(s); }

    /** Fundo de vidro em volta do que body desenhar (sem fundo se o cartão estiver "limpo" nos Ajustes). */
    void glass(Runnable body) {
        if (!vidro) { body.run(); return; }
        cv.save();
        RectF r = new RectF(0, 0, W, H);
        float rad = 36 * u;
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(0x01000000);
        p.setShadowLayer(40 * u, 0, 18 * u, 0x47000000);
        cv.drawRoundRect(r, rad, rad, p);
        p.clearShadowLayer();
        Path clip = new Path();
        clip.addRoundRect(r, rad, rad, Path.Direction.CW);
        cv.clipPath(clip);
        cv.drawColor(0x380E0E12);
        p.setShader(new LinearGradient(0, 0, W * .35f, H * 1.9f, new int[]{0x29FFFFFF, 0x0DFFFFFF, 0x14FFFFFF}, new float[]{0, .45f, 1}, Shader.TileMode.CLAMP));
        cv.drawRect(r, p);
        body.run();
        cv.restore();
        // borda: brilho forte na quina de cima à esquerda, some no meio, volta fraco embaixo à direita
        Paint e = new Paint(Paint.ANTI_ALIAS_FLAG);
        e.setStyle(Paint.Style.STROKE); e.setStrokeWidth(1.5f * u);
        e.setShader(new LinearGradient(0, 0, W * .3f, H * 1.6f, new int[]{0xB3FFFFFF, 0x14FFFFFF, 0, 0x1FFFFFFF, 0x66FFFFFF},
                new float[]{0, .28f, .55f, .8f, 1}, Shader.TileMode.CLAMP));
        RectF in = new RectF(.75f * u, .75f * u, W - .75f * u, H - .75f * u);
        cv.drawRoundRect(in, rad, rad, e);
    }

    Paint num(float size) {
        Paint p = paint(interSemi, size, corClock ? a1 : Color.WHITE);
        p.setLetterSpacing(-.035f);
        p.setFontFeatureSettings("tnum");
        return p;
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

    void label(String t, float x, float y, float maxW) {
        TextPaint lp = new TextPaint(paint(interSemi, 12 * u, W62));
        lp.setLetterSpacing(.02f);
        cv.drawText(TextUtils.ellipsize(t.toUpperCase(new Locale("pt", "BR")), lp, maxW, TextUtils.TruncateAt.END).toString(), x, y, lp);
    }

    void player(Mesa.St s) {
        Calendar now = Calendar.getInstance();
        float pad = 26 * u, cs = H - 2 * pad, vinW = vinil ? cs * 380f / 248f : cs;
        float sl = slide < 0 ? (s.playing ? 1 : 0) : slide;
        // vinil atrás da capa: sai pra direita tocando, gira
        if (vinil) disc(s, cs, vinW, sl, pad);
        cover(s, cs, pad);
        stackAndSide(s, now, pad, vinW);
    }

    void disc(Mesa.St s, float cs, float vinW, float sl, float pad) {
        float D = cs * .9f, cy = H / 2f, cx = pad + vinW * (.08f + .38f * sl) + D / 2, rd = D / 2;
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(0xFF0C0C0E);
        p.setShadowLayer(20 * u, 0, 8 * u, 0x73000000);
        cv.drawCircle(cx, cy, rd, p);
        p.clearShadowLayer();
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(.8f * u); p.setColor(0x1FFFFFFF);
        for (float f = .36f; f < .98f; f += .045f) cv.drawCircle(cx, cy, rd * f, p);
        p.setStyle(Paint.Style.FILL);
        p.setColor(Color.WHITE);  // a cor do sulco (12%) deixava a capinha do selo quase preta
        float lr = rd * .34f;
        if (s.art != null) {
            BitmapShader bs = new BitmapShader(s.art, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
            Matrix mx = new Matrix();
            float sc = 2 * lr / s.art.getWidth();
            mx.setScale(sc, sc); mx.postTranslate(cx - lr, cy - lr); mx.postRotate(slide < 0 ? (float) (s.pos * 72 % 360) : angle, cx, cy);
            bs.setLocalMatrix(mx);
            p.setShader(bs);
        } else p.setColor(a2);
        cv.drawCircle(cx, cy, lr, p);
        p.setShader(null);
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(2 * u); p.setColor(0xD9FFFFFF);
        cv.drawCircle(cx, cy, lr, p);
        p.setStyle(Paint.Style.FILL); p.setColor(0xFF0C0C0E);
        cv.drawCircle(cx, cy, rd * .04f, p);
    }

    void cover(Mesa.St s, float cs, float pad) {
        // capa arredondada com sombra
        RectF cover = new RectF(pad, pad, pad + cs, pad + cs);
        float cr = 18 * u;
        Paint sh = new Paint(Paint.ANTI_ALIAS_FLAG);
        sh.setColor(0xFF000000); sh.setShadowLayer(26 * u, 0, 10 * u, 0x59000000);
        cv.drawRoundRect(cover, cr, cr, sh);
        Paint cp = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        if (s.art != null) {
            BitmapShader bs = new BitmapShader(s.art, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
            Matrix mx = new Matrix();
            float sc = cs / s.art.getWidth();
            mx.setScale(sc, sc); mx.postTranslate(pad, pad);
            bs.setLocalMatrix(mx);
            cp.setShader(bs);
        } else cp.setShader(new LinearGradient(pad, pad, pad + cs, pad + cs, a2, 0xFF111111, Shader.TileMode.CLAMP));
        cv.drawRoundRect(cover, cr, cr, cp);
        if (s.art == null) icon(R.drawable.ic_headphones, cover.centerX(), cover.centerY(), 64 * u, 0x80FFFFFF);
        Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG);
        ring.setStyle(Paint.Style.STROKE); ring.setStrokeWidth(u); ring.setColor(0x1FFFFFFF);
        cv.drawRoundRect(cover, cr, cr, ring);
    }

    void stackAndSide(Mesa.St s, Calendar now, float pad, float vinW) {
        // relógio empilhado: HH, barra, tempos, MM (branco, Inter)
        float x0 = pad + vinW + 36 * u, sw = 150 * u, fs = 112 * u;
        Paint m = num(fs);
        Rect b = new Rect();
        m.getTextBounds("00", 0, 2, b);
        float hb = b.height(), total = 2 * hb + 14 * u + 5 * u + 6 * u + 11 * u + 14 * u, y = (H - total) / 2f;
        cv.drawText(String.format(Locale.ROOT, "%02d", now.get(Calendar.HOUR_OF_DAY)), x0, y - b.top, m);
        y += hb + 14 * u;
        float bx0 = x0 + 4 * u, bx1 = x0 + sw - 4 * u, frac = s.dur > 0 ? (float) Math.min(1, s.pos / s.dur) : 0;
        Paint bar = new Paint(Paint.ANTI_ALIAS_FLAG);
        bar.setColor(W18);
        cv.drawRoundRect(bx0, y, bx1, y + 5 * u, 9 * u, 9 * u, bar);
        bar.setColor(Color.WHITE);
        if (frac > 0) cv.drawRoundRect(bx0, y, bx0 + (bx1 - bx0) * frac, y + 5 * u, 9 * u, 9 * u, bar);
        y += 5 * u + 6 * u;
        Paint tm = paint(inter, 11 * u, W55);
        cv.drawText(fmt(s.pos), bx0, y + 9 * u, tm);
        tm.setTextAlign(Paint.Align.RIGHT);
        cv.drawText(fmt(s.dur), bx1, y + 9 * u, tm);
        y += 11 * u + 14 * u;
        cv.drawText(String.format(Locale.ROOT, "%02d", now.get(Calendar.MINUTE)), x0, y - b.top, m);

        // coluna: tag, música, artista e os 3 botões (sem fundo, divididos por igual)
        float tx = x0 + sw + 36 * u, tw = Math.max(40 * u, W - pad - 12 * u - tx);
        float btnC = H - pad - 30 * u, bs = 52 * u;
        buttons = new int[]{(int) tx, (int) (btnC - bs / 2 - 4 * u), (int) (tx + tw), (int) (btnC + bs / 2 + 4 * u)};
        float col = tw / 3;
        icon(R.drawable.ic_prev, tx + col * .5f, btnC, 30 * u, Color.WHITE);
        icon(s.playing ? R.drawable.ic_pause : R.drawable.ic_play, tx + col * 1.5f, btnC, 38 * u, Color.WHITE);
        icon(R.drawable.ic_next, tx + col * 2.5f, btnC, 30 * u, Color.WHITE);
        float yb = btnC - bs / 2 - 18 * u;
        TextPaint ap = new TextPaint(paint(inter, 15 * u, W62));
        String artist = TextUtils.ellipsize(s.artist, ap, tw, TextUtils.TruncateAt.END).toString();
        if (!artist.isEmpty()) { cv.drawText(artist, tx, yb - 4 * u, ap); yb -= 15 * u * 1.35f + 4 * u; }
        TextPaint tp = new TextPaint(paint(interSemi, 28 * u, Color.WHITE));
        tp.setLetterSpacing(-.01f);
        String title = s.title.isEmpty() ? "Nada tocando" : s.title;
        // o papel de parede redesenha 60×/s: o título só é diagramado de novo quando muda
        String tk = title + "|" + (int) tw + "|" + u;
        StaticLayout tl = TL.get(tk);
        if (tl == null) {
            if (TL.size() > 12) TL.clear();
            tl = StaticLayout.Builder.obtain(title, 0, title.length(), tp, (int) tw).setMaxLines(2)
                    .setEllipsize(TextUtils.TruncateAt.END).setLineSpacing(0, 1.0f).setIncludePad(false).setAlignment(Layout.Alignment.ALIGN_NORMAL).build();
            TL.put(tk, tl);
        }
        yb -= tl.getHeight();
        cv.save(); cv.translate(tx, yb); tl.draw(cv); cv.restore();
        yb -= 10 * u;
        String src = (s.src.isEmpty() ? "Mesa" : s.src) + " · " + (s.playing ? "tocando" : "pausado");
        label(src, tx, yb, tw);
    }

    /** Nada tocando: relógio grande, data e os anéis de bateria (tudo branco no vidro). */
    void idle(Mesa.St s) {
        Calendar now = Calendar.getInstance();
        float fs = 168 * u, pad = 44 * u;
        Paint m = num(fs);
        Rect b = new Rect();
        m.getTextBounds("00", 0, 2, b);
        float block = b.height() + 22 * u + 12 * u, y = (H - block) / 2f;
        String hh = String.format(Locale.ROOT, "%02d", now.get(Calendar.HOUR_OF_DAY)), mm = String.format(Locale.ROOT, "%02d", now.get(Calendar.MINUTE));
        int n = aneis ? Math.min(5, s.rings.size()) : 0;
        float x0 = n == 0 ? (W - m.measureText(hh + ":" + mm)) / 2f : pad;  // sem baterias: relógio no meio
        float xx = x0, base = y - b.top;
        cv.drawText(hh, xx, base, m);
        xx += m.measureText(hh);
        Paint cl = num(fs);
        cl.setAlpha((int) (255 * (.35f + .65f * colon)));
        cv.drawText(":", xx, base, cl);
        cv.drawText(mm, xx + m.measureText(":"), base, m);
        label(DAYS_LONG[now.get(Calendar.DAY_OF_WEEK) - 1] + ", " + now.get(Calendar.DAY_OF_MONTH) + " " + MON[now.get(Calendar.MONTH)],
                x0 + 4 * u, y + b.height() + 22 * u + 10 * u, W / 2f);


        float rw = 104 * u, gap = 30 * u, x = W - pad - n * rw - (n - 1) * gap;
        float top = (H - (rw + 14 * u + 20 * u)) / 2f;
        for (int i = 0; i < n; i++, x += rw + gap) ring(s.rings.get(i), x, top, rw);
    }
    static final String[] DAYS_LONG = {"domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"};

    private void meia(RectF oval, Paint p, float de, float giro, int pct) {
        p.setStrokeCap(Paint.Cap.ROUND);
        p.setColor(W18);
        cv.drawArc(oval, de, giro, false, p);
        if (pct <= 0) return;
        p.setColor(pct <= 20 ? 0xFFFF6B5E : Color.WHITE);
        cv.drawArc(oval, de, giro * Math.min(100, pct) / 100f * ringT, false, p);
    }

    void ring(Mesa.Ring r, float x, float top, float rw) {
        float cx = x + rw / 2, cy = top + rw / 2, rad = rw * .44f, st = rw * .09f;
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(st);
        RectF oval = new RectF(cx - rad, cy - rad, cx + rad, cy + rad);
        if (r.dir >= 0) {  // uma argola, meia de cada lado, enchendo de baixo pra cima
            meia(oval, p, 100, 160, r.pct);
            meia(oval, p, 80, -160, r.dir);
        } else {
            p.setColor(W18);
            cv.drawCircle(cx, cy, rad, p);
            if (r.pct > 0) {
                p.setStrokeCap(Paint.Cap.ROUND);
                p.setColor(r.pct <= 20 ? 0xFFFF6B5E : Color.WHITE);
                cv.drawArc(oval, -90, 3.6f * Math.min(100, r.pct) * ringT, false, p);
            }
        }
        icon(r.icon, cx, cy, rw * .38f, Color.WHITE);
        Paint lp = paint(interSemi, rw * .15f, Color.WHITE);
        if (r.dir >= 0 || "E".equals(r.lado)) cv.drawText("E", cx - rw * .31f, cy + rw * .055f, lp);
        if (r.dir >= 0 || "D".equals(r.lado)) cv.drawText("D", cx + rw * .31f - lp.measureText("D"), cy + rw * .055f, lp);
        String num = r.dir >= 0 ? r.pct + " · " + r.dir + "%" : r.pct < 0 ? "—" : r.pct + "%";
        Paint np = paint(interSemi, 18 * u, Color.WHITE);
        np.setFontFeatureSettings("tnum");
        float w = np.measureText(num) + (r.charging ? 16 * u : 0), ty = top + rw + 14 * u + 16 * u;
        cv.drawText(num, cx - w / 2, ty, np);
        if (r.charging) icon(R.drawable.ic_bolt, cx + w / 2 - 6 * u, ty - 6.5f * u, 14 * u, Color.WHITE);
    }
}
