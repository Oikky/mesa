package com.mesa.widget;

import android.content.Context;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.SystemClock;
import android.text.TextPaint;
import android.text.TextUtils;
import android.view.MotionEvent;
import android.view.View;
import java.util.Calendar;
import java.util.Locale;

/**
 * Widgets da própria Mesa na tela inicial, desenhados ao vivo (sem RemoteViews, então animam de
 * verdade): o que toca, vinil, relógio de ponteiro, calendário e baterias. Medidas em u = altura/300.
 */
class Tile extends View {
    // "card*": o cartão de hora + música (antes desenhado pelo papel de parede), em 4 versões
    static final String[] KINDS = {"card", "card-pc", "card-tab", "card-hora", "agora", "vinil", "relogio", "data", "baterias", "som"};
    static final String[] NAMES = {"Hora e música · troca arrastando", "Hora e música do PC", "Hora e música do tablet", "Só a hora",
            "Tocando agora", "Vinil", "Relógio", "Calendário", "Baterias", "Som do tablet"};
    static final int[][] CELLS = {{12, 3}, {12, 3}, {12, 3}, {12, 3}, {4, 4}, {3, 3}, {3, 3}, {3, 3}, {6, 3}, {6, 3}};  // tamanho inicial em células da grade
    static final int PC = 0, TAB = 1, HORA = 2;

    final String kind;
    final int k;
    float angle;  // giro do vinil
    long last;
    RectF box = new RectF();

    Tile(Context c, String kind) {
        super(c);
        this.kind = kind;
        int i = 0;
        while (i < KINDS.length - 1 && !KINDS[i].equals(kind)) i++;
        k = i;
    }

    static String name(String kind) {
        for (int i = 0; i < KINDS.length; i++) if (KINDS[i].equals(kind)) return NAMES[i];
        return kind;
    }

    /** Estado de agora, com a posição da música andando desde a última leitura. */
    static Mesa.St now() {
        Mesa.St s = Mesa.latest;
        if (s == null) { s = new Mesa.St(); s.idle = true; return s; }
        s = s.copy();
        if (s.playing) s.pos = Math.min(s.dur > 0 ? s.dur : Double.MAX_VALUE, s.pos + (SystemClock.elapsedRealtime() - Mesa.latestAt) / 1000.0);
        return s;
    }

    @Override protected void onDraw(Canvas cv) {
        if (kind.startsWith("card")) { card(cv); return; }
        float aw = CELLS[k][0], ah = CELLS[k][1];
        float bh = Math.min(getHeight(), getWidth() * ah / aw), bw = bh * aw / ah;  // conteúdo mantém o formato, no meio
        if ("baterias".equals(kind)) { bw = getWidth(); bh = getHeight(); }  // os anéis se espalham na largura que tiver
        box.set((getWidth() - bw) / 2, (getHeight() - bh) / 2, (getWidth() + bw) / 2, (getHeight() + bh) / 2);
        Mesa.St s = now();
        int iw = (int) bw, ih = (int) bh;
        // o vidro ocupa a célula toda (esticado, não sobra borda vazia em volta); o desenho fica no meio
        new Draw(getContext(), cv, getWidth(), getHeight(), Mesa.latestCor).glass(() -> {
            cv.save();
            cv.translate(box.left, box.top);
            Draw d = new Draw(getContext(), cv, iw, ih, Mesa.latestCor);
            switch (kind) {
                case "agora": agora(d, s); break;
                case "vinil": vinil(d, s); break;
                case "relogio": relogio(d); break;
                case "data": data(d); break;
                case "som": som(d); break;
                default: baterias(d, s);
            }
            cv.restore();
        });
        // relógio e vinil a 60 fps; o resto de meio em meio segundo (barra da música e minutos)
        if ("relogio".equals(kind) || "vinil".equals(kind)) postInvalidateOnAnimation();
        else postInvalidateDelayed(500);
    }

    void glow(Draw d, float cx, float cy, float r, float a) {
        Paint g = new Paint(Paint.ANTI_ALIAS_FLAG);
        g.setShader(new RadialGradient(cx, cy, r, Draw.alpha(d.a2, a), 0, Shader.TileMode.CLAMP));
        d.cv.drawRect(0, 0, d.W, d.H, g);
    }

    // ---------------- cartão hora + música ----------------

    int mode = -1;          // o que mostra: PC, TAB ou HORA
    float pos = Float.NaN;  // posição do carrossel (anda até mode; arrastando segue o dedo)
    float slide = -1, cAngle;
    long lastF;
    boolean prevPc, prevTab, dragging, moved, chosen;
    float downX, downY, startPos;
    int[] shown = new int[4];  // botões do que está parado na tela

    /** Estado de uma das três telas, com a posição da música andando desde a última leitura. */
    static Mesa.St st(int m) {
        Mesa.St b = m == PC ? Mesa.pcLatest : m == TAB ? Mesa.tabLatest : null;
        Mesa.St l = Mesa.latest;
        if (b == null) { b = new Mesa.St(); b.idle = true; if (l != null) b.rings.addAll(l.rings); return b; }
        b = b.copy();
        if (b.playing) b.pos = Math.min(b.dur > 0 ? b.dur : Double.MAX_VALUE, b.pos + (SystemClock.elapsedRealtime() - Mesa.latestAt) / 1000.0);
        return b;
    }

    static int cor(int m) { int c = m == PC ? Mesa.pcCor : m == TAB ? Mesa.tabCor : 0; return c == 0 ? Mesa.latestCor : c; }

    /** "Tudo junto" segue o que começa a tocar; arrastar escolhe na hora. */
    void follow() {
        Mesa.St p = Mesa.pcLatest, t = Mesa.tabLatest;
        boolean pp = p != null && p.playing, tp = t != null && t.playing;
        if (p == null && t == null) return;  // ainda não leu nada: espera pra escolher (mostra a hora enquanto isso)
        if (!chosen) { chosen = true; mode = pp ? PC : tp ? TAB : p != null && !p.idle ? PC : t != null && !t.idle ? TAB : HORA; }
        else if (!dragging) { if (pp && !prevPc) mode = PC; else if (tp && !prevTab) mode = TAB; }
        prevPc = pp; prevTab = tp;
    }

    void card(Canvas cv) {
        long now = SystemClock.uptimeMillis();
        float dt = lastF == 0 ? 0 : Math.min(.1f, (now - lastF) / 1000f);
        lastF = now;
        boolean multi = "card".equals(kind);
        if (multi) { follow(); if (mode < 0) mode = HORA; }
        else mode = "card-pc".equals(kind) ? PC : "card-tab".equals(kind) ? TAB : HORA;
        if (Float.isNaN(pos)) pos = mode;
        if (!dragging) { pos += (mode - pos) * Math.min(1, dt * 9); if (Math.abs(mode - pos) < .002f) pos = mode; }  // assenta rápido e freia no fim
        int W = getWidth(), H = getHeight();
        float target = st(Math.round(pos)).playing ? 1 : 0;
        slide = slide < 0 ? target : slide + (target - slide) * Math.min(1, dt * 2.2f);
        cAngle = (cAngle + dt * 72 * slide) % 360;
        float t = now / 1000f;
        Draw g = new Draw(getContext(), cv, W, H, cor(mode));
        g.glass(() -> {
            for (int m = (int) Math.floor(pos); m <= (int) Math.ceil(pos); m++) {
                if (m < 0 || m > 2) continue;
                float off = (m - pos) * W, vis = 1 - Math.min(1, Math.abs(m - pos));
                Draw d = new Draw(getContext(), cv, W, H, cor(m));
                d.slide = slide; d.angle = cAngle;
                d.pulse = .5f + .5f * (float) Math.sin(t * Math.PI);
                d.colon = .5f + .5f * (float) Math.cos(t * Math.PI);
                cv.save();
                cv.translate(off, 0);
                if (vis < .999f) cv.saveLayerAlpha(0, 0, W, H, (int) (255 * (.2f + .8f * vis)));
                Mesa.St sm = st(m);
                d.body(sm);
                if (m != HORA && sm.idle) {  // sem música: diz de quem é (senão fica igual ao "só a hora")
                    String who = m == PC ? (Mesa.pcOnline ? "PC · nada tocando" : "PC desconectado") : "Tablet · nada tocando";
                    d.label(who, 46 * d.u, 52 * d.u, W / 2f);
                }
                if (vis < .999f) cv.restore();
                cv.restore();
                if (m == mode && pos == mode) shown = d.buttons;
            }
            if (multi) {  // três pontinhos: onde está no carrossel
                Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
                float u = H / 300f, gap = 16 * u, y = H - 14 * u, x0 = W / 2f - gap;
                for (int i = 0; i < 3; i++) {
                    float near = 1 - Math.min(1, Math.abs(i - pos));
                    p.setColor(Draw.alpha(Color.WHITE, .28f + .62f * near));
                    g.cv.drawCircle(x0 + i * gap, y, (3 + 1.2f * near) * u, p);
                }
            }
        });
        postInvalidateOnAnimation();
    }

    boolean cardTouch(MotionEvent e) {
        float dx = e.getX() - downX, dy = e.getY() - downY;
        int slop = android.view.ViewConfiguration.get(getContext()).getScaledTouchSlop();
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                downX = e.getX(); downY = e.getY(); moved = false; dragging = false; startPos = pos;
                return true;
            case MotionEvent.ACTION_MOVE:
                if (Math.hypot(dx, dy) > slop) moved = true;
                // arrastar de lado troca (só no "tudo junto"); o pai não rouba o gesto (páginas da tela inicial)
                if (!dragging && "card".equals(kind) && Math.abs(dx) > slop && Math.abs(dx) > Math.abs(dy)) {
                    dragging = true;
                    getParent().requestDisallowInterceptTouchEvent(true);
                }
                if (dragging) {
                    float p = startPos - dx / getWidth();
                    pos = p < 0 ? p * .3f : p > 2 ? 2 + (p - 2) * .3f : p;  // passou da ponta: elástico
                }
                return true;
            case MotionEvent.ACTION_UP:
                if (dragging) {
                    int m = Math.round(pos);
                    if (m == mode && Math.abs(dx) > getWidth() * .12f) m += dx < 0 ? 1 : -1;
                    m = Math.max(0, Math.min(2, m));
                    if (m != mode) performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK);
                    mode = m; dragging = false;
                } else if (!moved && mode != HORA && pos == mode) {
                    int[] r = shown;
                    float x = e.getX(), y = e.getY();
                    if (x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) {
                        int third = Math.min(2, (int) ((x - r[0]) * 3 / (r[2] - r[0])));
                        send((mode == TAB ? "t:" : "") + new String[]{"prev", "toggle", "next"}[third]);
                    }
                }
                return true;
            case MotionEvent.ACTION_CANCEL:
                dragging = false;
                return true;
        }
        return true;
    }

    void send(String a) {
        performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY);
        Context app = getContext().getApplicationContext();
        new Thread(() -> { Mesa.update(app, a, false); postInvalidate(); }, "mesa-cmd").start();
    }

    // ---------------- tocando agora ----------------

    void agora(Draw d, Mesa.St s) {
        float u = d.u, W = d.W;
        glow(d, 0, 0, W * 1.1f, .45f);
        if (s.idle || s.title.isEmpty()) {
            d.icon(R.drawable.ic_headphones, W / 2, 120 * u, 64 * u, 0x8CFFFFFF);
            Paint p = d.paint(Draw.interSemi, 20 * u, Color.WHITE);
            p.setTextAlign(Paint.Align.CENTER);
            d.cv.drawText("Nada tocando", W / 2, 200 * u, p);
            Paint q = d.paint(Draw.inter, 14 * u, Draw.W55);
            q.setTextAlign(Paint.Align.CENTER);
            d.cv.drawText("toca algo no PC ou aqui", W / 2, 226 * u, q);
            return;
        }
        float cs = 128 * u, pad = 24 * u;
        d.cover(s, cs, pad);
        // play/pause (círculo branco) e próxima, à direita da capa
        Paint w = new Paint(Paint.ANTI_ALIAS_FLAG);
        w.setColor(Color.WHITE);
        d.cv.drawCircle(W - 54 * u, 56 * u, 30 * u, w);
        d.icon(s.playing ? R.drawable.ic_pause : R.drawable.ic_play, W - 54 * u, 56 * u, 26 * u, 0xFF0B0B0D);
        d.icon(R.drawable.ic_next, W - 54 * u, 122 * u, 28 * u, Color.WHITE);
        float tw = W - 2 * pad;
        d.label((s.src.isEmpty() ? "Mesa" : s.src) + " · " + (s.playing ? "tocando" : "pausado"), pad, 186 * u, tw);
        TextPaint tp = new TextPaint(d.paint(Draw.interSemi, 24 * u, Color.WHITE));
        d.cv.drawText(TextUtils.ellipsize(s.title, tp, tw, TextUtils.TruncateAt.END).toString(), pad, 216 * u, tp);
        TextPaint ap = new TextPaint(d.paint(Draw.inter, 15 * u, Draw.W62));
        d.cv.drawText(TextUtils.ellipsize(s.artist, ap, tw, TextUtils.TruncateAt.END).toString(), pad, 240 * u, ap);
        float y = 258 * u, frac = s.dur > 0 ? (float) Math.min(1, s.pos / s.dur) : 0;
        Paint bar = new Paint(Paint.ANTI_ALIAS_FLAG);
        bar.setColor(Draw.W18);
        d.cv.drawRoundRect(pad, y, W - pad, y + 5 * u, 3 * u, 3 * u, bar);
        bar.setColor(Color.WHITE);
        if (frac > 0) d.cv.drawRoundRect(pad, y, pad + tw * frac, y + 5 * u, 3 * u, 3 * u, bar);
        Paint tm = d.paint(Draw.inter, 11 * u, Draw.W55);
        tm.setFontFeatureSettings("tnum");
        d.cv.drawText(Draw.fmt(s.pos), pad, y + 22 * u, tm);
        tm.setTextAlign(Paint.Align.RIGHT);
        d.cv.drawText(Draw.fmt(s.dur), W - pad, y + 22 * u, tm);
    }

    // ---------------- vinil ----------------

    void vinil(Draw d, Mesa.St s) {
        float u = d.u, W = d.W, cx = W / 2, cy = 128 * u, rd = 104 * u;
        long t = SystemClock.uptimeMillis();
        if (last > 0 && s.playing) angle = (angle + (t - last) * .072f) % 360;  // 33⅓ rpm de mentirinha: 72°/s
        last = t;
        glow(d, cx, cy, rd * 1.8f, .35f);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(0xFF0C0C0E);
        p.setShadowLayer(18 * u, 0, 8 * u, 0x80000000);
        d.cv.drawCircle(cx, cy, rd, p);
        p.clearShadowLayer();
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(.8f * u); p.setColor(0x1FFFFFFF);
        for (float f = .36f; f < .98f; f += .045f) d.cv.drawCircle(cx, cy, rd * f, p);
        // reflexo parado por cima dos sulcos: é ele que dá a sensação do disco girando por baixo
        p.setStrokeWidth(rd * .5f);
        p.setShader(new android.graphics.SweepGradient(cx, cy, new int[]{0, 0x14FFFFFF, 0, 0, 0x14FFFFFF, 0}, null));
        d.cv.drawCircle(cx, cy, rd * .68f, p);
        p.setShader(null);
        p.setStyle(Paint.Style.FILL);
        float lr = rd * .36f;
        if (s.art != null && !s.idle) {
            BitmapShader bs = new BitmapShader(s.art, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
            Matrix mx = new Matrix();
            float sc = 2 * lr / s.art.getWidth();
            mx.setScale(sc, sc); mx.postTranslate(cx - lr, cy - lr); mx.postRotate(angle, cx, cy);
            bs.setLocalMatrix(mx);
            p.setShader(bs);
            p.setColor(Color.WHITE);
        } else p.setColor(d.a2);
        d.cv.drawCircle(cx, cy, lr, p);
        p.setShader(null);
        p.setColor(0xFF0C0C0E);
        d.cv.drawCircle(cx, cy, rd * .035f, p);
        // braço da agulha: encosta no disco quando toca
        float arm = s.playing ? 24 : 6;
        d.cv.save();
        d.cv.rotate(arm, W - 34 * u, 34 * u);
        Paint a = new Paint(Paint.ANTI_ALIAS_FLAG);
        a.setColor(0xFFD9DCDF); a.setStrokeWidth(5 * u); a.setStrokeCap(Paint.Cap.ROUND);
        d.cv.drawLine(W - 34 * u, 34 * u, W - 34 * u, 150 * u, a);
        a.setColor(Color.WHITE);
        d.cv.drawCircle(W - 34 * u, 34 * u, 11 * u, a);
        d.cv.drawRoundRect(W - 42 * u, 146 * u, W - 26 * u, 170 * u, 3 * u, 3 * u, a);
        d.cv.restore();
        TextPaint tp = new TextPaint(d.paint(Draw.interSemi, 17 * u, Color.WHITE));
        tp.setTextAlign(Paint.Align.CENTER);
        String title = s.idle || s.title.isEmpty() ? "Nada tocando" : s.title;
        d.cv.drawText(TextUtils.ellipsize(title, tp, W - 40 * u, TextUtils.TruncateAt.END).toString(), cx, 268 * u, tp);
        if (!s.idle && !s.artist.isEmpty()) {
            TextPaint ap = new TextPaint(d.paint(Draw.inter, 13 * u, Draw.W55));
            ap.setTextAlign(Paint.Align.CENTER);
            d.cv.drawText(TextUtils.ellipsize(s.artist, ap, W - 40 * u, TextUtils.TruncateAt.END).toString(), cx, 288 * u, ap);
        }
    }

    // ---------------- relógio de ponteiro ----------------

    void relogio(Draw d) {
        float u = d.u, cx = d.W / 2f, cy = d.H / 2f, R = 128 * u;
        Calendar c = Calendar.getInstance();
        float ms = c.get(Calendar.MILLISECOND), sec = c.get(Calendar.SECOND) + ms / 1000f;
        float min = c.get(Calendar.MINUTE) + sec / 60f, hr = c.get(Calendar.HOUR) + min / 60f;
        glow(d, cx, cy, R * 1.3f, .22f);
        Paint t = new Paint(Paint.ANTI_ALIAS_FLAG);
        t.setStrokeCap(Paint.Cap.ROUND);
        for (int i = 0; i < 60; i++) {
            boolean big = i % 5 == 0;
            t.setColor(big ? Color.WHITE : 0x40FFFFFF);
            t.setStrokeWidth((big ? 4 : 1.6f) * u);
            double a = Math.toRadians(i * 6);
            float r0 = R - (big ? 18 : 9) * u, sn = (float) Math.sin(a), cs = (float) -Math.cos(a);
            d.cv.drawLine(cx + sn * r0, cy + cs * r0, cx + sn * R, cy + cs * R, t);
        }
        Paint lp = d.paint(Draw.interSemi, 13 * u, d.a1);
        lp.setTextAlign(Paint.Align.CENTER);
        lp.setLetterSpacing(.08f);
        d.cv.drawText(Draw.DAYS[c.get(Calendar.DAY_OF_WEEK) - 1].toUpperCase(new Locale("pt", "BR")) + " " + c.get(Calendar.DAY_OF_MONTH), cx, cy + 62 * u, lp);
        hand(d, cx, cy, hr * 30, 66 * u, 9 * u, Color.WHITE, 0);
        hand(d, cx, cy, min * 6, 104 * u, 6 * u, Color.WHITE, 0);
        hand(d, cx, cy, sec * 6, 116 * u, 2.4f * u, d.a1, 22 * u);
        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        dot.setColor(d.a1);
        d.cv.drawCircle(cx, cy, 7 * u, dot);
        dot.setColor(0xFF0B0B0D);
        d.cv.drawCircle(cx, cy, 2.5f * u, dot);
    }

    void hand(Draw d, float cx, float cy, float deg, float len, float w, int col, float tail) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(col); p.setStrokeWidth(w); p.setStrokeCap(Paint.Cap.ROUND);
        p.setShadowLayer(6 * d.u, 0, 2 * d.u, 0x66000000);
        double a = Math.toRadians(deg);
        float sn = (float) Math.sin(a), cs = (float) -Math.cos(a);
        d.cv.drawLine(cx - sn * tail, cy - cs * tail, cx + sn * len, cy + cs * len, p);
    }

    // ---------------- calendário ----------------

    static final String[] MONTHS = {"janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"};

    void data(Draw d) {
        float u = d.u, W = d.W, pad = 26 * u;
        Calendar c = Calendar.getInstance();
        glow(d, W, 0, W * 1.1f, .3f);
        Paint wd = d.paint(Draw.interSemi, 17 * u, d.a1);
        wd.setLetterSpacing(.1f);
        d.cv.drawText(Draw.DAYS_LONG[c.get(Calendar.DAY_OF_WEEK) - 1].toUpperCase(new Locale("pt", "BR")), pad, 46 * u, wd);
        Paint big = d.paint(Draw.grot, 132 * u, Color.WHITE);
        big.setLetterSpacing(-.04f);
        big.setFontFeatureSettings("tnum");
        d.cv.drawText(String.valueOf(c.get(Calendar.DAY_OF_MONTH)), pad - 6 * u, 164 * u, big);
        Paint mo = d.paint(Draw.inter, 16 * u, Draw.W62);
        d.cv.drawText(MONTHS[c.get(Calendar.MONTH)] + " " + c.get(Calendar.YEAR), pad, 194 * u, mo);
        // a semana (dom a sáb) com hoje marcado
        int today = c.get(Calendar.DAY_OF_WEEK) - 1;
        Calendar w = (Calendar) c.clone();
        w.add(Calendar.DAY_OF_MONTH, -today);
        float cw = (W - 2 * pad) / 7f, y = 236 * u;
        Paint l = d.paint(Draw.interSemi, 11 * u, Draw.W55), n = d.paint(Draw.interSemi, 15 * u, Color.WHITE);
        l.setTextAlign(Paint.Align.CENTER); n.setTextAlign(Paint.Align.CENTER);
        n.setFontFeatureSettings("tnum");
        Paint hl = new Paint(Paint.ANTI_ALIAS_FLAG);
        hl.setColor(Color.WHITE);
        for (int i = 0; i < 7; i++, w.add(Calendar.DAY_OF_MONTH, 1)) {
            float x = pad + cw * (i + .5f);
            d.cv.drawText("DSTQQSS".substring(i, i + 1), x, y, l);
            if (i == today) { d.cv.drawCircle(x, y + 23 * u, 15 * u, hl); n.setColor(0xFF0B0B0D); }
            else n.setColor(i == 0 ? Draw.W55 : Color.WHITE);
            d.cv.drawText(String.valueOf(w.get(Calendar.DAY_OF_MONTH)), x, y + 28.5f * u, n);
        }
    }

    // ---------------- baterias ----------------

    void baterias(Draw d, Mesa.St s) {
        float u = d.u, W = d.W, H = d.H;
        int n = Math.min(4, s.rings.size());
        if (n == 0) return;
        float rw = 116 * u, gap = (W - n * rw) / (n + 1), x = gap, top = (H - (rw + 14 * u + 20 * u + 24 * u)) / 2f;
        TextPaint np = new TextPaint(d.paint(Draw.inter, 14 * u, Draw.W55));
        np.setTextAlign(Paint.Align.CENTER);
        for (int i = 0; i < n; i++, x += rw + gap) {
            Mesa.Ring r = s.rings.get(i);
            d.ring(r, x, top, rw);
            d.cv.drawText(TextUtils.ellipsize(r.name, np, rw + gap * .8f, TextUtils.TruncateAt.END).toString(), x + rw / 2, top + rw + 58 * u, np);
        }
    }

    // ---------------- som do tablet ----------------

    static final float SOM_X0 = 30, SOM_X1 = 570, SOM_Y = 142;  // trilho do volume, em u
    String saida = "";
    int vol, volMax = 1;
    boolean mudo, somDrag;
    long somLido;

    /** Lê o Android no máximo 2x por segundo (cada pergunta vai até outro processo); no dedo, vale o que o dedo pôs. */
    void leSom() {
        long t = SystemClock.uptimeMillis();
        if (somLido != 0 && t - somLido < 450) return;
        somLido = t;
        android.media.AudioManager m = Som.am(getContext());
        saida = Som.saidaAtual(getContext());
        mudo = Som.mudo(getContext());
        volMax = Math.max(1, m.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC));
        if (!somDrag) vol = m.getStreamVolume(android.media.AudioManager.STREAM_MUSIC);
    }

    void som(Draw d) {
        leSom();
        float u = d.u, x0 = SOM_X0 * u, x1 = SOM_X1 * u, y = SOM_Y * u, f = Math.min(1, vol / (float) volMax);
        glow(d, 0, 0, d.W * .8f, .3f);
        d.label("Saída do tablet", x0, 44 * u, 380 * u);
        TextPaint n = new TextPaint(d.paint(Draw.interSemi, 27 * u, Color.WHITE));
        d.cv.drawText(TextUtils.ellipsize(saida, n, 420 * u, TextUtils.TruncateAt.END).toString(), x0, 80 * u, n);
        Paint pc = d.paint(Draw.interSemi, 27 * u, Color.WHITE);
        pc.setTextAlign(Paint.Align.RIGHT);
        pc.setFontFeatureSettings("tnum");
        d.cv.drawText(Math.round(f * 100) + "%", x1, 80 * u, pc);
        // volume: trilho com a capa clara de fader
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        float hx = x0 + 14 * u + (x1 - x0 - 28 * u) * f;
        p.setColor(Draw.W18);
        d.cv.drawRoundRect(x0, y - 5 * u, x1, y + 5 * u, 5 * u, 5 * u, p);
        p.setColor(Color.WHITE);
        d.cv.drawRoundRect(x0, y - 5 * u, hx, y + 5 * u, 5 * u, 5 * u, p);
        p.setColor(0xFFDCDEE0);
        d.cv.drawRoundRect(hx - 14 * u, y - 24 * u, hx + 14 * u, y + 24 * u, 7 * u, 7 * u, p);
        p.setColor(0xFF111112);
        d.cv.drawRect(hx - 1.5f * u, y - 15 * u, hx + 1.5f * u, y + 15 * u, p);
        somBotao(d, 0, R.drawable.ic_speaker, "Trocar saída", false);
        somBotao(d, 1, mudo ? R.drawable.ic_mic_off : R.drawable.ic_mic, mudo ? "Mic mutado" : "Mutar mic", mudo);
        somBotao(d, 2, R.drawable.ic_sliders, "Mais", false);
    }

    void somBotao(Draw d, int i, int icone, String nome, boolean on) {
        float u = d.u, w = 172 * u, x = SOM_X0 * u + i * (w + 12 * u), y = 196 * u, h = 74 * u;
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(on ? 0xFFDCDEE0 : 0x26FFFFFF);
        d.cv.drawRoundRect(x, y, x + w, y + h, 16 * u, 16 * u, p);
        int cor = on ? 0xFF111112 : Color.WHITE;
        Paint t = d.paint(Draw.interSemi, 17 * u, cor);
        float tw = t.measureText(nome), ini = x + (w - tw - 34 * u) / 2;
        d.icon(icone, ini + 12 * u, y + h / 2, 24 * u, cor);
        d.cv.drawText(nome, ini + 34 * u, y + h / 2 + 6 * u, t);
    }

    boolean somTouch(MotionEvent e) {
        float u = box.height() / 300f, x = (e.getX() - box.left) / u, y = (e.getY() - box.top) / u;
        boolean fader = Math.abs((downY - box.top) / u - SOM_Y) < 40;
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                downX = e.getX(); downY = e.getY(); moved = false; somDrag = false;
                break;
            case MotionEvent.ACTION_MOVE:
                if (Math.hypot(e.getX() - downX, e.getY() - downY) > android.view.ViewConfiguration.get(getContext()).getScaledTouchSlop()) moved = true;
                // no trilho, arrastar de lado é o volume: a tela inicial não troca de página
                if (!somDrag && fader && moved && Math.abs(e.getX() - downX) > Math.abs(e.getY() - downY)) {
                    somDrag = true;
                    getParent().requestDisallowInterceptTouchEvent(true);
                }
                if (somDrag) somVolume(x);
                break;
            case MotionEvent.ACTION_UP:
                if (!somDrag && !moved) {
                    if (fader) somVolume(x);
                    else if (y > 190 && y < 276 && x > SOM_X0 && x < SOM_X1) {
                        performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY);
                        int i = Math.min(2, (int) ((x - SOM_X0) / 184));
                        if (i == 1) Som.mic(getContext());
                        else if (i == 0) Som.troca((android.app.Activity) getContext());
                        else ((Home) getContext()).abreSom();
                    }
                }
                somDrag = false; somLido = 0;
                break;
            case MotionEvent.ACTION_CANCEL: somDrag = false; break;
            default:
        }
        invalidate();
        return true;
    }

    void somVolume(float x) {
        int v = Math.round(Math.max(0, Math.min(1, (x - SOM_X0 - 14) / (SOM_X1 - SOM_X0 - 28))) * volMax);
        if (v == vol) return;
        vol = v;
        Som.volume(getContext(), android.media.AudioManager.STREAM_MUSIC, v);
    }

    // ---------------- toque ----------------

    @Override public boolean onTouchEvent(MotionEvent e) {
        if (!isEnabled()) return false;  // prévia da galeria
        if (kind.startsWith("card")) return cardTouch(e);
        if ("som".equals(kind)) return somTouch(e);
        if (e.getActionMasked() == MotionEvent.ACTION_DOWN) return true;
        if (e.getActionMasked() != MotionEvent.ACTION_UP) return true;
        float u = box.height() / 300f, x = e.getX() - box.left, y = e.getY() - box.top;
        Mesa.St s = now();
        String pre = s.fromTab ? "t:" : "";
        String a = null;
        if ("agora".equals(kind) && !s.idle) {
            float bx = box.width() - 54 * u;
            if (Math.hypot(x - bx, y - 56 * u) < 40 * u) a = pre + "toggle";
            else if (Math.hypot(x - bx, y - 122 * u) < 34 * u) a = pre + "next";
        } else if ("vinil".equals(kind) && !s.idle) a = pre + "toggle";
        if (a != null) send(a);  // fora dos botões não faz nada (abrir a Mesa sem PC não serve)
        return true;
    }
}
