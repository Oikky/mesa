package com.mesa.widget;

import android.animation.LayoutTransition;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.appwidget.AppWidgetHost;
import android.appwidget.AppWidgetHostView;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.Window;
import android.view.animation.DecelerateInterpolator;
import android.widget.BaseAdapter;
import android.widget.FrameLayout;
import android.widget.GridView;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RemoteViews;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Tela inicial da Mesa: páginas (arrastar pro lado) com uma grade de células quadradas. Widgets de
 * qualquer app, os da Mesa e apps ficam em células, com o mesmo espaço entre eles na horizontal e na
 * vertical, e nunca um em cima do outro. Segurar = modo edição (arrastar, esticar, ×, + Página);
 * puxar pra cima abre a gaveta de apps; segurar um app na gaveta põe ele na página.
 */
public class Home extends Activity {
    static final int HOST_ID = 0x4D45, REQ_BIND = 1, REQ_CONF = 2;

    FrameLayout root, layer;
    View grid, ghost;
    GridView drawer;
    ScrollView gallery;
    LinearLayout list, bar, dots;
    String openApp;
    TextView update, gear;
    AppWidgetHost host;
    AppWidgetManager awm;
    boolean editing;
    final List<ResolveInfo> apps = new ArrayList<>();
    final List<AppWidgetProviderInfo> providers = new ArrayList<>();
    AppWidgetProviderInfo pending;
    int pendingId, stage;  // stage: 1 esperando a permissão do Android, 2 esperando a tela de configurar do app
    // páginas: page = a escolhida, pagePos = onde a tela está agora (anda entre as duas)
    int page, pages = 1;
    float pagePos;
    ValueAnimator pager;
    boolean paging, onCard;
    float px0, py0, pageStart;
    int slop;
    GestureDetector g;
    android.app.Dialog som;  // painel do som do tablet (aberto pelo widget dele)

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Wall.hold = false;  // gaveta começa fechada (Home recriado com ela aberta não congela o fundo)
        Window w = getWindow();
        w.setDecorFitsSystemWindows(false);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        awm = AppWidgetManager.getInstance(this);
        host = new AppWidgetHost(this, HOST_ID);
        slop = ViewConfiguration.get(this).getScaledTouchSlop();
        root = new FrameLayout(this) {
            /** Arrastar de lado em cima de um widget também troca de página; pra cima abre a gaveta. */
            @Override public boolean onInterceptTouchEvent(MotionEvent e) {
                if (e.getActionMasked() == MotionEvent.ACTION_DOWN) { px0 = e.getRawX(); py0 = e.getRawY(); paging = false; onCard = overCarousel(e.getX(), e.getY()); }
                return !onCard && startGesture(e);  // em cima do cartão que troca arrastando, o lado é dele
            }
        };
        grid = new View(this) {  // pontinhos da grade, só no modo edição
            final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas cv) {
                p.setColor(0x40FFFFFF);
                float c = cell();
                for (int i = 0; i <= cols(); i++)
                    for (int j = 0; j <= rows(); j++) cv.drawCircle(gx() + i * c, gy() + j * c, dp(2), p);
            }
        };
        grid.setAlpha(0);
        root.addView(grid, new FrameLayout.LayoutParams(-1, -1));
        layer = new FrameLayout(this);  // widgets e apps de todas as páginas
        layer.setClipChildren(false);  // a sombra do vidro passa da borda do widget (cortada vira um quadrado)
        root.addView(layer, new FrameLayout.LayoutParams(-1, -1));
        ghost = new View(this);  // onde o item vai cair (modo edição, arrastando)
        GradientDrawable gd0 = new GradientDrawable();
        gd0.setCornerRadius(dp(22)); gd0.setColor(0x1FFFFFFF); gd0.setStroke(dp(2), 0x66FFFFFF, dp(8), dp(6));
        ghost.setBackground(gd0);
        ghost.setVisibility(View.GONE);
        root.addView(ghost, new FrameLayout.LayoutParams(0, 0));

        dots = new LinearLayout(this);  // pontinhos das páginas
        dots.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams dlp = new FrameLayout.LayoutParams(-2, dp(24), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        dlp.bottomMargin = dp(14);
        root.addView(dots, dlp);

        bar = new LinearLayout(this);  // modo edição: + Widgets, + Página, Ajustes, Pronto
        bar.setGravity(Gravity.CENTER);
        bar.addView(pill("+ Widgets", v -> openGallery(true)));
        bar.addView(pill("+ Página", v -> { pages++; goPage(pages - 1); }));
        bar.addView(pill("Ajustes", v -> startActivity(new Intent(this, Ajustes.class))));
        bar.addView(pill("Pronto", v -> edit(false)));
        bar.setVisibility(View.GONE);
        FrameLayout.LayoutParams blp = new FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        blp.bottomMargin = dp(48);
        root.addView(bar, blp);

        update = pill("Atualização do app", v -> Ajustes.download(this));
        root.addView(update, corner());

        drawer = new GridView(this);
        drawer.setNumColumns(GridView.AUTO_FIT);
        drawer.setColumnWidth(dp(120));
        drawer.setVerticalSpacing(dp(20));
        drawer.setPadding(dp(64), dp(72), dp(64), dp(40));
        drawer.setClipToPadding(false);
        drawer.setBackgroundColor(0xF2060608);  // quase opaco: os widgets não vazam por trás dos ícones
        drawer.setVisibility(View.GONE);
        drawer.setAdapter(new Apps());
        drawer.setOnItemClickListener((p, v, i, id) -> launch(key(apps.get(i))));
        drawer.setOnItemLongClickListener((p, v, i, id) -> { appMenu(v, key(apps.get(i))); return true; });
        root.addView(drawer, new FrameLayout.LayoutParams(-1, -1));

        gallery = new ScrollView(this);  // galeria: um grupo por app (sanfona), a Mesa primeiro
        gallery.setBackgroundColor(0xFA0B0B0D);  // quase opaco: a tela de trás não confunde a leitura
        gallery.setVisibility(View.GONE);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(dp(56), dp(64), dp(56), dp(60));
        list.setLayoutTransition(new LayoutTransition());
        gallery.addView(list);
        root.addView(gallery, new FrameLayout.LayoutParams(-1, -1));

        gear = pill("Ajustes", v -> startActivity(new Intent(this, Ajustes.class)));
        gear.setVisibility(View.GONE);
        root.addView(gear, corner());
        setContentView(root);

        g = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent e) { return true; }
            @Override public boolean onSingleTapUp(MotionEvent e) { if (editing) edit(false); return true; }
            @Override public void onLongPress(MotionEvent e) { if (!editing) edit(true); }
            @Override public boolean onFling(MotionEvent a, MotionEvent e, float vx, float vy) {
                if (!editing && vy < -800 && Math.abs(vy) > Math.abs(vx)) openDrawer(true);
                return true;
            }
        });
        root.setOnTouchListener((v, e) -> {
            if (e.getActionMasked() == MotionEvent.ACTION_DOWN) { px0 = e.getRawX(); py0 = e.getRawY(); paging = false; }
            if (paging) { pageTouch(e); return true; }
            if (startGesture(e)) {  // virou arrasto de página: o detector de toque esquece (sem segurar/tocar)
                MotionEvent c = MotionEvent.obtain(e);
                c.setAction(MotionEvent.ACTION_CANCEL);
                g.onTouchEvent(c);
                c.recycle();
                return true;
            }
            return g.onTouchEvent(e);
        });
        // gaveta: puxar pra baixo no topo da lista fecha
        GestureDetector gd = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onFling(MotionEvent a, MotionEvent e, float vx, float vy) {
                if (vy > 800 && !drawer.canScrollVertically(-1)) { openDrawer(false); return true; }
                return false;
            }
        });
        drawer.setOnTouchListener((v, e) -> { gd.onTouchEvent(e); return false; });
        root.post(this::restore);
    }

    @Override protected void onStart() { super.onStart(); host.startListening(); }

    @Override protected void onStop() { super.onStop(); host.stopListening(); }

    @Override protected void onDestroy() { if (som != null) som.dismiss(); super.onDestroy(); }

    void abreSom() { if (som == null || !som.isShowing()) som = Som.abre(this, false); }

    @Override protected void onResume() {
        super.onResume();
        Mesa.refresh(this);
        load();
        SharedPreferences sp = getSharedPreferences("mesa", 0);
        if (Mesa.base(this).isEmpty() && !sp.getBoolean("asked", false)) {  // primeira vez: configurar
            sp.edit().putBoolean("asked", true).apply();
            startActivity(new Intent(this, Ajustes.class));
        }
        int mine = 0;
        try { mine = (int) getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode(); } catch (Exception ignored) { /* fica 0 */ }
        update.setVisibility(sp.getInt("apk", 0) > mine ? View.VISIBLE : View.GONE);
        if (stage != 0) root.post(this::resumePending);
    }

    /**
     * Voltou do pedido do Android ou da tela de configurar do widget. O resultado não serve: como a
     * tela inicial é singleTask, o Android responde "cancelado" assim que abre a outra tela. Por isso
     * confere se o widget ficou ligado de verdade.
     */
    void resumePending() {
        if (pending == null) { stage = 0; return; }
        if (stage == 1) {
            stage = 0;
            if (awm.getAppWidgetInfo(pendingId) != null) configure();
            else { host.deleteAppWidgetId(pendingId); pending = null; }
        } else if (stage == 2) { stage = 0; placeNew(); }
    }

    @Override protected void onNewIntent(Intent i) {  // Home de novo: fecha tudo e volta pra 1ª página
        super.onNewIntent(i);
        boolean busy = drawer.getVisibility() == View.VISIBLE || gallery.getVisibility() == View.VISIBLE || editing;
        openDrawer(false); openGallery(false); edit(false);
        if (!busy) goPage(0);
    }

    @Override public void onBackPressed() {
        if (gallery.getVisibility() == View.VISIBLE) openGallery(false);
        else if (editing) edit(false);
        else openDrawer(false);  // tela inicial não sai com o voltar
    }

    // ---------------- grade ----------------
    // shortcut: posições em células da tela deitada (16 colunas); em pé (10) o que não cabe é puxado pra dentro e pode encostar

    int cols() { return root.getWidth() > root.getHeight() ? 16 : 10; }

    float cell() { return (root.getWidth() - 2f * gx()) / cols(); }

    int rows() { return Math.max(1, (int) ((root.getHeight() - gy() - dp(44)) / cell())); }  // embaixo: pontinhos das páginas

    int gx() { return dp(24); }

    int gy() { return dp(48); }  // abaixo da barra de status

    int gap() { return dp(18); }  // espaço entre itens: igual na horizontal e na vertical

    boolean overlaps(Cell a, int page, int c, int r, int w, int h) {
        return a.page == page && c < a.c + a.w && a.c < c + w && r < a.r + a.h && a.r < r + h;
    }

    boolean free(int page, int c, int r, int w, int h, Cell skip) {
        if (c < 0 || r < 0 || c + w > cols() || r + h > rows()) return false;
        for (int i = 0; i < layer.getChildCount(); i++) {
            Cell o = (Cell) layer.getChildAt(i);
            if (o != skip && overlaps(o, page, c, r, w, h)) return false;
        }
        return true;
    }

    /** Lugar livre mais perto de (c, r) na página; null se não cabe. */
    int[] nearest(int page, int c, int r, int w, int h, Cell skip) {
        int[] best = null;
        long bd = Long.MAX_VALUE;
        for (int y = 0; y + h <= rows(); y++)
            for (int x = 0; x + w <= cols(); x++) {
                long d = (long) (x - c) * (x - c) + (long) (y - r) * (y - r) * 2;  // prefere andar de lado a descer
                if (d < bd && free(page, x, y, w, h, skip)) { bd = d; best = new int[]{x, y}; }
            }
        return best;
    }

    /** Põe um item novo: primeiro lugar livre (de cima pra baixo) da página atual, senão numa página nova. */
    void drop(Cell v, int w, int h) {
        w = Math.min(w, cols()); h = Math.min(h, rows());
        for (int p = page; ; p++) {
            if (p >= pages) pages = p + 1;
            int[] at = nearest(p, 0, 0, w, h, null);
            if (at != null) { v.page = p; v.c = at[0]; v.r = at[1]; v.w = w; v.h = h; break; }
        }
        layer.addView(v);
        put(v);
        if (v.page != page) goPage(v.page);
    }

    /** Célula → pixels. Widgets ficam com o espaço (gap) em volta; app usa a célula toda (o nome precisa). */
    void put(Cell v) {
        v.w = Math.min(v.w, cols()); v.h = Math.min(v.h, rows());
        v.c = Math.max(0, Math.min(v.c, cols() - v.w)); v.r = Math.max(0, Math.min(v.r, rows() - v.h));
        float k = cell();
        int gp = v.app != null ? 0 : gap();
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(Math.round(v.w * k - gp), Math.round(v.h * k - gp));
        lp.leftMargin = Math.round(gx() + v.c * k + gp / 2f);
        lp.topMargin = Math.round(gy() + v.r * k + gp / 2f);
        v.setLayoutParams(lp);
        v.setTranslationY(0);
        v.setTranslationX((v.page - pagePos) * root.getWidth());
        if (v.getChildAt(0) instanceof AppWidgetHostView) {
            float d = getResources().getDisplayMetrics().density;
            int wd = (int) (lp.width / d), hd = (int) (lp.height / d);
            ((AppWidgetHostView) v.getChildAt(0)).updateAppWidgetSize(null, wd, hd, wd, hd);
        }
    }

    void showGhost(int page, int c, int r, int w, int h, boolean app) {
        float k = cell();
        int gp = app ? 0 : gap();
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(Math.round(w * k - gp), Math.round(h * k - gp));
        lp.leftMargin = Math.round(gx() + c * k + gp / 2f);
        lp.topMargin = Math.round(gy() + r * k + gp / 2f);
        ghost.setLayoutParams(lp);
        ghost.setTranslationX((page - pagePos) * root.getWidth());
        ghost.setVisibility(View.VISIBLE);
    }

    // ---------------- páginas ----------------

    /** Começo de um gesto da tela: de lado = páginas, pra cima = gaveta. */
    boolean startGesture(MotionEvent e) {
        if (e.getActionMasked() != MotionEvent.ACTION_MOVE || drawer.getVisibility() == View.VISIBLE || gallery.getVisibility() == View.VISIBLE) return false;
        float dx = e.getRawX() - px0, dy = e.getRawY() - py0;
        // 2× o slop: o cartão que troca arrastando pega o gesto antes (ele pede pro pai não roubar)
        if (Math.abs(dx) > 2 * slop && Math.abs(dx) > 1.3f * Math.abs(dy)) {
            paging = true; pageStart = pagePos; px0 = e.getRawX();
            if (pager != null) pager.cancel();
            return true;
        }
        if (!editing && dy < -3 * slop && Math.abs(dy) > 1.5f * Math.abs(dx)) { openDrawer(true); return true; }
        return false;
    }

    boolean overCarousel(float x, float y) {
        for (int i = 0; i < layer.getChildCount(); i++) {
            Cell c = (Cell) layer.getChildAt(i);
            if (c.page != page || !(c.getChildAt(0) instanceof Tile) || !"card".equals(((Tile) c.getChildAt(0)).kind)) continue;
            if (x >= c.getLeft() && x <= c.getRight() && y >= c.getTop() && y <= c.getBottom()) return true;
        }
        return false;
    }

    void pageTouch(MotionEvent e) {
        if (!paging) return;
        float dx = e.getRawX() - px0, W = root.getWidth();
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_MOVE:
                float p = pageStart - dx / W;
                setPagePos(p < 0 ? p * .25f : p > pages - 1 ? pages - 1 + (p - pages + 1) * .25f : p);  // nas pontas: elástico
                break;
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                paging = false;
                int to = Math.round(pagePos);
                if (to == Math.round(pageStart) && Math.abs(dx) > W * .15f) to += dx < 0 ? 1 : -1;
                goPage(Math.max(0, Math.min(pages - 1, to)));
                break;
            default:
        }
    }

    void setPagePos(float p) {
        pagePos = p;
        int W = root.getWidth();
        for (int i = 0; i < layer.getChildCount(); i++) {
            Cell c = (Cell) layer.getChildAt(i);
            if (c.mode != 0) continue;  // o que está no dedo fica com o dedo
            c.setTranslationX((c.page - p) * W);
            // página fora da tela não desenha (relógio e vinil animam 60×/s)
            c.setVisibility(Math.abs(c.page - p) < 1 ? View.VISIBLE : View.INVISIBLE);
        }
        for (int i = 0; i < dots.getChildCount(); i++) {
            float near = 1 - Math.min(1, Math.abs(i - p));
            View d = dots.getChildAt(i);
            d.setAlpha(.35f + .65f * near);
            d.setScaleX(1 + .35f * near); d.setScaleY(1 + .35f * near);
        }
    }

    void goPage(int to) {
        page = Math.max(0, Math.min(Math.max(pages - 1, 0), to));
        buildDots();
        if (pager != null) pager.cancel();
        pager = ValueAnimator.ofFloat(pagePos, page);
        pager.setDuration((long) (180 + 160 * Math.min(1, Math.abs(page - pagePos))));
        pager.setInterpolator(new DecelerateInterpolator(2));
        pager.addUpdateListener(a -> setPagePos((float) a.getAnimatedValue()));
        pager.addListener(new android.animation.AnimatorListenerAdapter() {
            @Override public void onAnimationEnd(android.animation.Animator a) { publishCard(); }
        });
        pager.start();
    }

    void buildDots() {
        dots.removeAllViews();
        if (pages > 1 || editing) for (int i = 0; i < pages; i++) {
            View d = new View(this);
            GradientDrawable o = new GradientDrawable();
            o.setShape(GradientDrawable.OVAL); o.setColor(Color.WHITE);
            d.setBackground(o);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(6), dp(6));
            lp.leftMargin = lp.rightMargin = dp(5);
            int to = i;
            d.setOnClickListener(v -> goPage(to));
            dots.addView(d, lp);
        }
        setPagePos(pagePos);
    }

    /** Página vazia some ao sair do modo edição (sempre fica pelo menos uma). */
    void pruneEmpty() {
        for (int p = pages - 1; p >= 0 && pages > 1; p--) {
            boolean empty = true;
            for (int i = 0; i < layer.getChildCount(); i++) if (((Cell) layer.getChildAt(i)).page == p) { empty = false; break; }
            if (!empty) continue;
            for (int i = 0; i < layer.getChildCount(); i++) { Cell c = (Cell) layer.getChildAt(i); if (c.page > p) c.page--; }
            pages--;
            if (page > p || page >= pages) page = Math.max(0, page - 1);
        }
        pagePos = page;
        save();
        goPage(page);
    }

    /** O brilho do papel de parede fica atrás do primeiro cartão de hora + música da página. */
    void publishCard() {
        int x = 0, y = 0, w = 0;
        for (int i = 0; i < layer.getChildCount(); i++) {
            Cell c = (Cell) layer.getChildAt(i);
            if (c.page == page && c.getChildAt(0) instanceof Tile && ((Tile) c.getChildAt(0)).kind.startsWith("card")) {
                FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) c.getLayoutParams();
                x = lp.leftMargin; y = lp.topMargin; w = lp.width;
                break;
            }
        }
        SharedPreferences sp = getSharedPreferences("mesa", 0);
        if (sp.getInt("cardX", -1) == x && sp.getInt("cardY", -1) == y && sp.getInt("cardW", -1) == w) return;
        sp.edit().putInt("cardX", x).putInt("cardY", y).putInt("cardW", w).putLong("cardV", System.currentTimeMillis()).apply();
    }

    // ---------------- itens ----------------

    /** Coloca de volta o que estava salvo; na 1ª vez depois da versão com páginas, converte o que tinha. */
    void restore() {
        layer.removeAllViews();
        SharedPreferences sp = getSharedPreferences("mesa", 0);
        pages = Math.max(1, sp.getInt("pages", 1));
        boolean old = !sp.getBoolean("grid2", false);
        float k = cell();
        List<Cell> later = new ArrayList<>();
        if (old) {  // o cartão era desenhado pelo papel de parede: vira o widget "tudo junto" no mesmo lugar
            android.graphics.Rect r = Wall.card(this, root.getWidth(), root.getHeight());
            Cell c = new Cell(-100, new Tile(this, "card"), null);
            c.c = Math.round((r.left - gx()) / k); c.r = Math.round((r.top - gy()) / k);
            c.w = Math.max(4, Math.round(r.width() / k)); c.h = Math.max(2, Math.round(r.height() / k));
            later.add(c);
        }
        try {
            JSONArray a = new JSONArray(sp.getString("widgets", "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                int id = o.getInt("id");
                Cell c;
                if (o.has("app")) c = new Cell(id, null, o.getString("app"));
                else if (o.has("k")) c = new Cell(id, new Tile(this, o.getString("k")), null);
                else {
                    AppWidgetProviderInfo info = awm.getAppWidgetInfo(id);
                    if (info == null) { host.deleteAppWidgetId(id); continue; }  // app desinstalado
                    c = new Cell(id, host.createView(getApplicationContext(), id, info), null);
                }
                if (c.app != null && c.getChildCount() == 0) continue;  // app desinstalado
                if (o.has("c")) { c.page = o.optInt("p"); c.c = o.getInt("c"); c.r = o.getInt("r"); c.w = o.getInt("w"); c.h = o.getInt("h"); }
                else {  // versão antiga: pixels soltos
                    c.c = Math.round((o.getInt("x") - gx()) / k); c.r = Math.round((o.getInt("y") - gy()) / k);
                    c.w = Math.max(1, Math.round(o.getInt("w") / k)); c.h = Math.max(1, Math.round(o.getInt("h") / k));
                }
                later.add(c);
            }
        } catch (Exception e) { android.util.Log.e("Mesa", "widgets", e); }
        if (old) for (String key : sp.getString("pins", "").split(",")) {  // atalhos fixados viram apps na grade
            if (key.isEmpty()) continue;
            Cell c = new Cell(-1, null, key);
            if (c.getChildCount() == 0) continue;
            c.c = 0; c.r = rows() - 1; c.w = c.h = 1;
            later.add(c);
        }
        int next = -200;
        for (Cell c : later) {
            if (c.id < 0 && c.id > -100) c.id = next--;
            c.w = Math.min(c.w, cols()); c.h = Math.min(c.h, rows());
            int[] at = free(c.page, c.c, c.r, c.w, c.h, null) ? new int[]{c.c, c.r} : nearest(c.page, c.c, c.r, c.w, c.h, null);
            if (at == null) { drop(c, c.w, c.h); continue; }  // não coube: próxima página livre
            c.c = at[0]; c.r = at[1];
            if (c.page >= pages) pages = c.page + 1;
            layer.addView(c);
            put(c);
        }
        if (old) { sp.edit().putBoolean("grid2", true).apply(); save(); }
        page = Math.min(page, pages - 1);
        pagePos = page;
        buildDots();
        publishCard();
    }

    void save() {
        JSONArray a = new JSONArray();
        for (int i = 0; i < layer.getChildCount(); i++) {
            Cell c = (Cell) layer.getChildAt(i);
            try {
                JSONObject o = new JSONObject().put("id", c.id).put("p", c.page).put("c", c.c).put("r", c.r).put("w", c.w).put("h", c.h);
                if (c.app != null) o.put("app", c.app);
                else if (c.getChildAt(0) instanceof Tile) o.put("k", ((Tile) c.getChildAt(0)).kind);
                a.put(o);
            } catch (Exception ignored) { /* números sempre entram */ }
        }
        getSharedPreferences("mesa", 0).edit().putString("widgets", a.toString()).putInt("pages", pages).apply();
    }

    int newId() {
        int id = -200;
        for (int i = 0; i < layer.getChildCount(); i++) id = Math.min(id, ((Cell) layer.getChildAt(i)).id - 1);
        return id;
    }

    void add(AppWidgetProviderInfo info) {
        openGallery(false);
        pending = info;
        pendingId = host.allocateAppWidgetId();
        if (awm.bindAppWidgetIdIfAllowed(pendingId, info.getProfile(), info.provider, null)) configure();
        else { stage = 1; startActivityForResult(new Intent(AppWidgetManager.ACTION_APPWIDGET_BIND)  // o Android pergunta uma vez
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, pendingId)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER, info.provider)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER_PROFILE, info.getProfile()), REQ_BIND); }
    }

    void configure() {
        boolean optional = (pending.widgetFeatures & AppWidgetProviderInfo.WIDGET_FEATURE_CONFIGURATION_OPTIONAL) != 0;
        if (pending.configure != null && !optional) {
            try { stage = 2; host.startAppWidgetConfigureActivityForResult(this, pendingId, 0, REQ_CONF, null); return; }
            catch (Exception e) { android.util.Log.e("Mesa", "configurar widget", e); }
        }
        placeNew();
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        // nada aqui: o onResume confere em resumePending (o resultado chega "cancelado" antes da hora)
    }

    /** Widget de outro app: entra no primeiro lugar livre, no tamanho mínimo que o app pede. */
    void placeNew() {
        AppWidgetProviderInfo info = pending;
        pending = null;
        float k = cell();
        drop(new Cell(pendingId, host.createView(getApplicationContext(), pendingId, info), null),
                (int) Math.max(2, Math.ceil(info.minWidth / k)), (int) Math.max(2, Math.ceil(info.minHeight / k)));
        save();
        edit(true);
    }

    /** Widget da própria Mesa: entra no primeiro lugar livre, no tamanho dele em células. */
    void addTile(String kind) {
        openGallery(false);
        int[] sz = Tile.CELLS[java.util.Arrays.asList(Tile.KINDS).indexOf(kind)];
        drop(new Cell(newId(), new Tile(this, kind), null), sz[0], sz[1]);
        save();
        publishCard();
        edit(true);
    }

    /** Segurar um app na gaveta: vai pra página atual (1 célula) e já entra no modo edição pra arrumar. */
    void addApp(String k) {
        Cell c = new Cell(newId(), null, k);
        if (c.getChildCount() == 0) return;
        drawer.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
        openDrawer(false);
        drop(c, 1, 1);
        save();
        edit(true);
    }

    void remove(Cell c) {
        if (c.id >= 0) host.deleteAppWidgetId(c.id);
        layer.removeView(c);
        save();
        publishCard();
    }

    void edit(boolean on) {
        if (on == editing) return;
        editing = on;
        if (on) { openDrawer(false); root.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); }
        bar.setVisibility(on ? View.VISIBLE : View.GONE);
        grid.animate().alpha(on ? 1 : 0).setDuration(200).start();
        for (int i = 0; i < layer.getChildCount(); i++) layer.getChildAt(i).invalidate();
        if (on) buildDots(); else pruneEmpty();
    }

    void openGallery(boolean open) {
        if (open) {
            providers.clear();
            providers.addAll(awm.getInstalledProviders());
            String me = getPackageName();
            providers.sort((a, b) -> {  // Mesa primeiro, depois por app e nome
                boolean ma = a.provider.getPackageName().equals(me), mb = b.provider.getPackageName().equals(me);
                if (ma != mb) return ma ? -1 : 1;
                return (app(a) + " · " + a.loadLabel(getPackageManager())).compareToIgnoreCase(app(b) + " · " + b.loadLabel(getPackageManager()));
            });
            openApp = me;
            list.setLayoutTransition(null);  // abrir já montado, sem animar tudo
            buildGallery();
            list.setLayoutTransition(new LayoutTransition());
            gallery.scrollTo(0, 0);
            gallery.setVisibility(View.VISIBLE);
            gallery.setAlpha(0); gallery.setTranslationY(dp(40));
            gallery.animate().alpha(1).translationY(0).setDuration(220).start();
        } else if (gallery.getVisibility() == View.VISIBLE) {
            gallery.animate().alpha(0).translationY(dp(40)).setDuration(160).withEndAction(() -> gallery.setVisibility(View.GONE)).start();
        }
    }

    String app(AppWidgetProviderInfo i) {
        try { return getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(i.provider.getPackageName(), 0)).toString(); }
        catch (Exception e) { return i.provider.getPackageName(); }
    }

    /** Um item da grade: widget de outro app (id ≥ 0), widget da Mesa (Tile) ou app (app = pacote/atividade). */
    class Cell extends FrameLayout {
        int id, page, c, r, w = 1, h = 1;
        final String app;
        final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG), dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        float downX, downY;
        int mode;  // 0 nada, 1 mover, 2 esticar
        int sc, sr, sw, sh, sp;  // como estava ao pegar (volta pra lá se não couber)
        int[] target;
        boolean longFired;
        final Runnable flip = this::flipPage;
        int flipDir;
        // segurou: entra no modo edição e já sai arrastando sem precisar soltar
        final Runnable longPress = () -> { longFired = true; grab(1); edit(true); };

        Cell(int id, View v, String app) {
            super(Home.this);
            this.id = id;
            this.app = app;
            setWillNotDraw(false);
            setClipChildren(false);
            line.setStyle(Paint.Style.STROKE); line.setStrokeWidth(dp(2)); line.setColor(0xB3FFFFFF);
            dot.setColor(Color.WHITE);
            if (app != null) v = appView(app);
            if (v == null) return;
            if (v instanceof AppWidgetHostView) v.setPadding(0, 0, 0, 0);
            addView(v, new LayoutParams(-1, -1));
        }

        void grab(int m) {
            mode = m; sc = c; sr = r; sw = w; sh = h; sp = page; target = new int[]{c, r};
            getParent().requestDisallowInterceptTouchEvent(true);
            bringToFront();
            animate().scaleX(1.04f).scaleY(1.04f).setDuration(120).start();
        }

        @Override public boolean onInterceptTouchEvent(MotionEvent e) {
            if (editing) return true;
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = e.getRawX(); downY = e.getRawY(); longFired = false;
                    postDelayed(longPress, ViewConfiguration.getLongPressTimeout());
                    break;
                case MotionEvent.ACTION_MOVE:
                    if (Math.hypot(e.getRawX() - downX, e.getRawY() - downY) > slop) removeCallbacks(longPress);
                    break;
                default: removeCallbacks(longPress);
            }
            return longFired;
        }

        @Override public boolean onTouchEvent(MotionEvent e) {
            if (!editing) return false;
            float rx = e.getRawX(), ry = e.getRawY(), k = cell();
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    if (mode != 0) return true;  // veio do segurar: já está pego
                    downX = rx; downY = ry;
                    float lx = e.getX(), ly = e.getY(), hit = dp(40);
                    if (lx < hit && ly < hit) { remove(this); return true; }
                    grab(app == null && lx > getWidth() - hit && ly > getHeight() - hit ? 2 : 1);
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = rx - downX, dy = ry - downY;
                    if (mode == 1) {
                        setTranslationX(dx); setTranslationY(dy);  // a página anda por baixo, o item fica no dedo
                        // perto da borda: depois de um instante passa pra página do lado (cria uma no fim)
                        int dir = rx < dp(36) ? -1 : rx > root.getWidth() - dp(36) ? 1 : 0;
                        if (dir != flipDir) { removeCallbacks(flip); flipDir = dir; if (dir != 0 && !(dir < 0 && page == 0)) postDelayed(flip, 550); }
                        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) getLayoutParams();
                        int gp = app != null ? 0 : gap();
                        int tc = Math.round((lp.leftMargin + dx - gx() - gp / 2f) / k), tr = Math.round((lp.topMargin + dy - gy() - gp / 2f) / k);
                        target = nearest(page, tc, tr, w, h, this);
                    } else if (mode == 2) {
                        int nw = Math.max(1, Math.round((sw * k + dx) / k)), nh = Math.max(1, Math.round((sh * k + dy) / k));
                        ViewGroup.LayoutParams lp = getLayoutParams();
                        lp.width = (int) Math.max(k - gap(), sw * k - gap() + dx); lp.height = (int) Math.max(k - gap(), sh * k - gap() + dy);
                        setLayoutParams(lp);
                        target = free(page, c, r, nw, nh, this) ? new int[]{c, r, nw, nh} : null;
                    }
                    if (target != null) showGhost(page, target[0], target[1], target.length > 2 ? target[2] : w, target.length > 2 ? target[3] : h, app != null);
                    else ghost.setVisibility(View.GONE);
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    removeCallbacks(flip); flipDir = 0;
                    boolean still = Math.hypot(rx - downX, ry - downY) < slop;
                    if (still && app != null && mode == 1 && !longFired && e.getActionMasked() == MotionEvent.ACTION_UP) {
                        appMenu(this, app);  // app na tela, modo edição: tocar sem arrastar abre o menu dele
                    }
                    longFired = false;
                    if (target != null) {
                        c = target[0]; r = target[1];
                        if (target.length > 2) { w = target[2]; h = target[3]; }
                    } else if (mode == 1 && page != sp) {  // na página nova não coube: volta
                        page = sp; c = sc; r = sr;
                    } else if (mode == 2) { w = sw; h = sh; }
                    ghost.setVisibility(View.GONE);
                    mode = 0;
                    animate().scaleX(1).scaleY(1).setDuration(160).start();
                    put(this);
                    save();
                    publishCard();
                    return true;
                default:
            }
            return true;
        }

        void flipPage() {
            int to = page + flipDir;
            if (to < 0) return;
            if (to >= pages) pages = to + 1;
            page = to;
            goPage(to);
            root.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
            target = nearest(page, c, r, w, h, this);
            postDelayed(flip, 900);  // segurando na borda: continua passando
        }

        @Override protected void dispatchDraw(Canvas cv) {
            super.dispatchDraw(cv);
            if (!editing) return;
            float rad = app != null ? dp(16) : dp(22), w = getWidth(), h = getHeight(), in = dp(2);
            cv.drawRoundRect(new RectF(in, in, w - in, h - in), rad, rad, line);
            if (app == null) cv.drawCircle(w - dp(14), h - dp(14), dp(9), dot);  // esticar
            cv.drawCircle(dp(16), dp(16), dp(12), dot);  // tirar
            Paint x = new Paint(Paint.ANTI_ALIAS_FLAG);
            x.setColor(0xFF0B0B0D); x.setStrokeWidth(dp(2)); x.setStrokeCap(Paint.Cap.ROUND);
            float c = dp(16), d = dp(5);
            cv.drawLine(c - d, c - d, c + d, c + d, x); cv.drawLine(c + d, c - d, c - d, c + d, x);
        }
    }

    /** App na grade: ícone sem moldura e o nome embaixo; tocar abre. */
    View appView(String k) {
        String[] p = k.split("/", 2);
        Drawable ic;
        CharSequence name;
        try {
            android.content.pm.ActivityInfo ai = getPackageManager().getActivityInfo(new android.content.ComponentName(p[0], p[1]), 0);
            ic = ai.loadIcon(getPackageManager());
            name = ai.loadLabel(getPackageManager());
        } catch (Exception e) { return null; }  // desinstalado
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        ImageView iv = new ImageView(this);
        iv.setImageDrawable(ic);
        int s = Math.min(dp(56), (int) (cell() * .6f));
        box.addView(iv, new LinearLayout.LayoutParams(s, s));
        TextView t = text(name, 12, 0xF2FFFFFF);
        t.setGravity(Gravity.CENTER);
        t.setShadowLayer(dp(4), 0, dp(1), 0xCC000000);  // legível em cima de fundo claro
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = dp(6);
        box.addView(t, lp);
        box.setContentDescription(name);
        box.setOnClickListener(v -> launch(k));
        return box;
    }

    /** Galeria em sanfona: cada app é uma linha; tocar abre os widgets dele (prévia, nome e tamanho) e fecha o outro. */
    void buildGallery() {
        list.removeAllViews();
        TextView h = text("Widgets", 30, Color.WHITE);
        h.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        h.setPadding(dp(4), 0, 0, dp(16));
        list.addView(h);
        Map<String, List<AppWidgetProviderInfo>> groups = new LinkedHashMap<>();
        for (AppWidgetProviderInfo i : providers) groups.computeIfAbsent(i.provider.getPackageName(), k -> new ArrayList<>()).add(i);
        for (Map.Entry<String, List<AppWidgetProviderInfo>> gr : groups.entrySet()) {
            String pkg = gr.getKey();
            boolean open = pkg.equals(openApp);
            LinearLayout head = new LinearLayout(this);
            head.setGravity(Gravity.CENTER_VERTICAL);
            head.setPadding(dp(18), dp(14), dp(22), dp(14));
            head.setBackground(glass(dp(18)));
            ImageView ic = new ImageView(this);
            try { ic.setImageDrawable(getPackageManager().getApplicationIcon(pkg)); } catch (Exception ignored) { /* sem ícone */ }
            head.addView(ic, new LinearLayout.LayoutParams(dp(40), dp(40)));
            TextView n = text(pkg.equals(getPackageName()) ? "Mesa" : app(gr.getValue().get(0)), 18, Color.WHITE);
            n.setPadding(dp(16), 0, 0, 0);
            head.addView(n, new LinearLayout.LayoutParams(0, -2, 1));
            int c = gr.getValue().size() + (pkg.equals(getPackageName()) ? Tile.KINDS.length : 0);
            head.addView(text(c + (c == 1 ? " widget" : " widgets"), 14, 0x8CFFFFFF));
            TextView chev = text("›", 26, 0xB3FFFFFF);
            chev.setPadding(dp(18), 0, 0, dp(4));
            chev.setRotation(open ? 90 : 0);
            head.addView(chev);
            head.setOnClickListener(v -> { openApp = open ? null : pkg; buildGallery(); });
            LinearLayout.LayoutParams hl = new LinearLayout.LayoutParams(-1, -2);
            hl.topMargin = dp(10);
            list.addView(head, hl);
            if (!open) continue;
            HorizontalScrollView hs = new HorizontalScrollView(this);
            hs.setHorizontalScrollBarEnabled(false);
            LinearLayout row = new LinearLayout(this);
            row.setPadding(0, dp(14), 0, dp(10));
            if (pkg.equals(getPackageName())) for (String kd : Tile.KINDS) {  // os da Mesa: prévia ao vivo
                boolean wide = kd.startsWith("card");
                LinearLayout box = new LinearLayout(this);
                box.setOrientation(LinearLayout.VERTICAL);
                FrameLayout pv = new FrameLayout(this);
                if (!wide) { pv.setBackground(glass(dp(22))); pv.setPadding(dp(14), dp(14), dp(14), dp(14)); }
                pv.addView(new Tile(this, kd), new FrameLayout.LayoutParams(-1, -1));
                box.addView(pv, new LinearLayout.LayoutParams(-1, wide ? dp(150) : dp(190)));
                TextView tn = text(Tile.name(kd), 15, Color.WHITE);
                tn.setPadding(dp(4), dp(10), dp(4), 0);
                box.addView(tn);
                TextView ts = text(wide && "card".equals(kd) ? "Mesa · PC, tablet ou só a hora" : "Mesa · ao vivo", 13, 0x8CFFFFFF);
                ts.setPadding(dp(4), 0, dp(4), 0);
                box.addView(ts);
                box.setOnClickListener(v -> addTile(kd));
                // a prévia não pega o toque (senão o play tocaria a música)
                pv.getChildAt(0).setEnabled(false);
                pv.getChildAt(0).setClickable(false);
                LinearLayout.LayoutParams tl = new LinearLayout.LayoutParams(wide ? dp(580) : dp(300), -2);
                tl.rightMargin = dp(20);
                row.addView(box, tl);
            }
            for (AppWidgetProviderInfo info : gr.getValue()) {
                View t = tile(info);
                t.setOnClickListener(v -> add(info));
                LinearLayout.LayoutParams tl = new LinearLayout.LayoutParams(dp(300), -2);
                tl.rightMargin = dp(20);
                row.addView(t, tl);
            }
            hs.addView(row);
            list.addView(hs);
        }
    }

    View tile(AppWidgetProviderInfo info) {
        LinearLayout box = new LinearLayout(Home.this);
        box.setOrientation(LinearLayout.VERTICAL);
        FrameLayout pv = new FrameLayout(Home.this);
        pv.setBackground(glass(dp(22)));
        pv.setPadding(dp(14), dp(14), dp(14), dp(14));
        View prev = preview(info, pv);
        pv.addView(prev, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
        box.addView(pv, new LinearLayout.LayoutParams(-1, dp(190)));
        TextView t = text(info.loadLabel(getPackageManager()), 15, Color.WHITE);
        t.setPadding(dp(4), dp(10), dp(4), 0);
        box.addView(t);
        int cw = (int) Math.max(2, Math.ceil(info.minWidth / cell())), ch = (int) Math.max(2, Math.ceil(info.minHeight / cell()));  // em células da grade
        TextView s = text(app(info) + " · " + cw + "×" + ch, 13, 0x8CFFFFFF);
        s.setPadding(dp(4), 0, dp(4), 0);
        box.addView(s);
        return box;
    }

    View preview(AppWidgetProviderInfo info, ViewGroup parent) {
        if (info.provider.getPackageName().equals(getPackageName()) && Mesa.latest != null) {  // o da Mesa: o cartão de agora
            Bitmap bm = Bitmap.createBitmap(1168, 300, Bitmap.Config.ARGB_8888);
            new Draw(Home.this, new Canvas(bm), 1168, 300, Mesa.latestCor).render(Mesa.latest);
            ImageView iv = new ImageView(Home.this);
            iv.setImageBitmap(bm);
            iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
            iv.setLayoutParams(new FrameLayout.LayoutParams(-1, -1));
            return iv;
        }
        Drawable d = info.loadPreviewImage(Home.this, 0);
        if (d != null) {
            ImageView iv = new ImageView(Home.this);
            iv.setImageDrawable(d);
            iv.setAdjustViewBounds(true);
            iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
            iv.setLayoutParams(new FrameLayout.LayoutParams(-1, -1));
            return iv;
        }
        if (info.previewLayout != 0) {
            try { return new RemoteViews(info.provider.getPackageName(), info.previewLayout).apply(Home.this, parent); }
            catch (Exception ignored) { /* cai pro ícone */ }
        }
        ImageView iv = new ImageView(Home.this);
        iv.setImageDrawable(info.loadIcon(Home.this, 0));
        iv.setLayoutParams(new FrameLayout.LayoutParams(dp(72), dp(72)));
        return iv;
    }

    // ---------------- gaveta ----------------

    static String key(ResolveInfo r) { return r.activityInfo.packageName + "/" + r.activityInfo.name; }

    void launch(String k) {
        String[] p = k.split("/", 2);
        // o ícone da Mesa instalado pelo Chrome abre a tela cheia daqui, que não quebra com as barras do Android
        if (p[0].startsWith("org.chromium.webapk") && Tela.serve(this)
                && p[0].equals(Mesa.webApk(this, new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(Mesa.base(this) + "/"))))) {
            startActivity(new Intent(this, Tela.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return;
        }
        try {
            startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                    .setClassName(p[0], p[1]).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception e) { android.widget.Toast.makeText(this, "App não encontrado", android.widget.Toast.LENGTH_SHORT).show(); }
    }

    void openDrawer(boolean open) {
        if (open == (drawer.getVisibility() == View.VISIBLE)) return;
        gear.setVisibility(open ? View.VISIBLE : View.GONE);
        if (open) {
            drawer.setVisibility(View.VISIBLE);
            drawer.setAlpha(0); drawer.setTranslationY(dp(60));
            // widgets ao vivo (relógio, vinil) param de desenhar escondidos atrás da gaveta: rolagem lisa
            drawer.animate().alpha(1).translationY(0).setDuration(220)
                    .withEndAction(() -> { layer.setVisibility(View.INVISIBLE); dots.setAlpha(0); Wall.hold = true; }).start();
        } else {
            layer.setVisibility(View.VISIBLE); dots.setAlpha(1); Wall.hold = false;
            drawer.animate().alpha(0).translationY(dp(60)).setDuration(180).withEndAction(() -> drawer.setVisibility(View.GONE)).start();
        }
    }

    /** Segurar um app na gaveta: pôr na tela inicial, informações ou desinstalar. */
    void appMenu(View anchor, String k) {
        String pkg = k.split("/", 2)[0];
        anchor.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
        android.widget.PopupMenu m = new android.widget.PopupMenu(this, anchor);
        if (anchor.getParent() != layer) m.getMenu().add(0, 1, 0, "Pôr na tela inicial");  // já está na tela: não repete
        m.getMenu().add(0, 2, 1, "Informações do app");
        boolean system = false;
        try { system = (getPackageManager().getApplicationInfo(pkg, 0).flags & android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0; }
        catch (Exception ignored) { /* trata como app normal */ }
        if (!system && !pkg.equals(getPackageName())) m.getMenu().add(0, 3, 2, "Desinstalar");  // app do sistema não sai
        m.setOnMenuItemClickListener(it -> {
            android.net.Uri u = android.net.Uri.parse("package:" + pkg);
            if (it.getItemId() == 1) addApp(k);
            else if (it.getItemId() == 2) startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, u));
            else startActivity(new Intent(Intent.ACTION_DELETE, u));  // o Android pergunta "Desinstalar?"
            return true;
        });
        m.show();
    }

    /** App desinstalado some da tela inicial também. */
    void dropGone() {
        boolean changed = false;
        for (int i = layer.getChildCount() - 1; i >= 0; i--) {
            Cell c = (Cell) layer.getChildAt(i);
            if (c.app == null) continue;
            try { getPackageManager().getActivityInfo(new android.content.ComponentName(c.app.split("/", 2)[0], c.app.split("/", 2)[1]), 0); }
            catch (Exception e) { layer.removeViewAt(i); changed = true; }
        }
        if (changed) save();
    }

    void load() {
        if (layer != null) dropGone();
        Intent i = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> l = getPackageManager().queryIntentActivities(i, 0);
        labels.clear(); icons.clear();  // app instalado/atualizado desde a última vez
        l.sort((a, b) -> label(a).compareToIgnoreCase(label(b)));
        apps.clear();
        apps.addAll(l);
        ((BaseAdapter) drawer.getAdapter()).notifyDataSetChanged();
    }

    // nome e ícone custam ida ao sistema + decodificar: lidos uma vez só (senão a gaveta engasga rolando)
    final java.util.HashMap<String, String> labels = new java.util.HashMap<>();
    final java.util.HashMap<String, Drawable> icons = new java.util.HashMap<>();

    String label(ResolveInfo r) {
        return labels.computeIfAbsent(key(r), k -> r.loadLabel(getPackageManager()).toString());
    }

    Drawable icon(ResolveInfo r) {
        return icons.computeIfAbsent(key(r), k -> r.loadIcon(getPackageManager()));
    }

    // ---------------- miudezas ----------------

    GradientDrawable glass(int radius) {
        GradientDrawable gd = new GradientDrawable();
        gd.setCornerRadius(radius); gd.setColor(0x380E0E12); gd.setStroke(dp(1), 0x33FFFFFF);
        return gd;
    }

    TextView pill(String t, View.OnClickListener l) {
        TextView v = text(t, 15, Color.WHITE);
        v.setPadding(dp(20), dp(10), dp(20), dp(10));
        GradientDrawable gd = new GradientDrawable();
        gd.setCornerRadius(dp(22)); gd.setColor(0x40FFFFFF);
        v.setBackground(gd);
        v.setOnClickListener(l);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
        lp.leftMargin = lp.rightMargin = dp(6);
        v.setLayoutParams(lp);
        return v;
    }

    FrameLayout.LayoutParams corner() {
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.END);
        lp.topMargin = dp(44); lp.rightMargin = dp(28);
        return lp;
    }

    TextView text(CharSequence t, float sp, int color) {
        TextView v = new TextView(this);
        v.setText(t); v.setTextSize(sp); v.setTextColor(color);
        v.setSingleLine(); v.setEllipsize(android.text.TextUtils.TruncateAt.END);
        return v;
    }

    int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    class Apps extends BaseAdapter {
        @Override public int getCount() { return apps.size(); }
        @Override public Object getItem(int i) { return apps.get(i); }
        @Override public long getItemId(int i) { return i; }
        @Override public View getView(int i, View v, ViewGroup parent) {
            LinearLayout box = (LinearLayout) v;
            if (box == null) {
                box = new LinearLayout(Home.this);
                box.setOrientation(LinearLayout.VERTICAL);
                box.setGravity(Gravity.CENTER_HORIZONTAL);
                ImageView img = new ImageView(Home.this);
                box.addView(img, new LinearLayout.LayoutParams(dp(64), dp(64)));
                TextView t = text("", 13, 0xE6FFFFFF);
                t.setGravity(Gravity.CENTER);
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
                lp.topMargin = dp(8);
                box.addView(t, lp);
            }
            ResolveInfo r = apps.get(i);
            ((ImageView) box.getChildAt(0)).setImageDrawable(icon(r));
            ((TextView) box.getChildAt(1)).setText(label(r));
            return box;
        }
    }
}
