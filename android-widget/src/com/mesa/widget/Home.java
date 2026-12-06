package com.mesa.widget;

import android.animation.LayoutTransition;
import android.app.Activity;
import android.appwidget.AppWidgetHost;
import android.appwidget.AppWidgetHostView;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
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
import android.widget.BaseAdapter;
import android.widget.FrameLayout;
import android.widget.GridView;
import android.widget.HorizontalScrollView;
import android.widget.ScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RemoteViews;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Tela inicial da Mesa: o papel de parede desenha o cartão animado; por cima, widgets de qualquer app
 * (segurar na tela > + Widgets, com prévia), soltos: arrasta pra mover, puxa a bolinha do canto pra
 * esticar, × tira. Puxar pra cima abre a gaveta de apps.
 */
public class Home extends Activity {
    static final int HOST_ID = 0x4D45, REQ_BIND = 1, REQ_CONF = 2, CARD = -1;

    FrameLayout root, layer;
    GridView drawer;
    ScrollView gallery;
    LinearLayout list;
    String openApp;
    LinearLayout pins, bar;
    TextView update, gear;
    AppWidgetHost host;
    AppWidgetManager awm;
    boolean editing;
    final List<ResolveInfo> apps = new ArrayList<>();
    final List<AppWidgetProviderInfo> providers = new ArrayList<>();
    AppWidgetProviderInfo pending;
    int pendingId, stage;  // stage: 1 esperando a permissão do Android, 2 esperando a tela de configurar do app
    View grid;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Wall.hold = false;  // gaveta começa fechada (Home recriado com ela aberta não congela o fundo)
        Window w = getWindow();
        w.setDecorFitsSystemWindows(false);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        awm = AppWidgetManager.getInstance(this);
        host = new AppWidgetHost(this, HOST_ID);
        root = new FrameLayout(this);
        grid = new View(this) {  // pontinhos da grade, só no modo edição
            final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas cv) {
                p.setColor(0x40FFFFFF);
                float c = cell();
                for (float x = gx(); x <= getWidth() - gx() + 1; x += c)
                    for (float y = gy(); y <= getHeight() - dp(24) + 1; y += c) cv.drawCircle(x, y, dp(2), p);
            }
        };
        grid.setAlpha(0);
        root.addView(grid, new FrameLayout.LayoutParams(-1, -1));
        layer = new FrameLayout(this);  // widgets e o "fantasma" do cartão
        root.addView(layer, new FrameLayout.LayoutParams(-1, -1));

        pins = new LinearLayout(this);
        pins.setGravity(Gravity.CENTER);
        pins.setPadding(dp(14), dp(10), dp(14), dp(10));
        pins.setBackground(glass(dp(28)));
        root.addView(pins, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL));

        bar = new LinearLayout(this);  // modo edição: + Widgets, Ajustes, Pronto
        bar.setGravity(Gravity.CENTER);
        bar.addView(pill("+ Widgets", v -> openGallery(true)));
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
        drawer.setBackgroundColor(0xD9000000);
        drawer.setVisibility(View.GONE);
        drawer.setAdapter(new Apps());
        drawer.setOnItemClickListener((p, v, i, id) -> launch(key(apps.get(i))));
        drawer.setOnItemLongClickListener((p, v, i, id) -> { pin(key(apps.get(i)), label(apps.get(i))); return true; });
        root.addView(drawer, new FrameLayout.LayoutParams(-1, -1));

        gallery = new ScrollView(this);  // galeria: um grupo por app (sanfona), a Mesa primeiro
        gallery.setBackgroundColor(0xF20B0B0D);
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

        GestureDetector g = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent e) { return true; }
            @Override public boolean onSingleTapUp(MotionEvent e) {
                if (editing) edit(false); else tap(e.getX(), e.getY());
                return true;
            }
            @Override public void onLongPress(MotionEvent e) { if (!editing) edit(true); }
            @Override public boolean onFling(MotionEvent a, MotionEvent e, float vx, float vy) {
                if (!editing && vy < -800 && Math.abs(vy) > Math.abs(vx)) openDrawer(true);
                return true;
            }
        });
        root.setOnTouchListener((v, e) -> g.onTouchEvent(e));
        // gaveta e galeria: puxar pra baixo no topo da lista fecha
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
        root.post(this::layoutPins);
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

    // ---------------- grade ----------------

    float cell() { return (root.getWidth() - 2f * gx()) / (root.getWidth() > root.getHeight() ? 16 : 10); }

    int gx() { return dp(24); }

    int gy() { return dp(48); }  // abaixo da barra de status

    int snapX(float x) { float c = cell(); return Math.round(gx() + Math.round((x - gx()) / c) * c); }

    int snapY(float y) { float c = cell(); return Math.round(gy() + Math.max(0, Math.round((y - gy()) / c)) * c); }

    int snapLen(float v) { float c = cell(); return Math.round(Math.max(1, Math.round(v / c)) * c); }

    @Override protected void onNewIntent(Intent i) {  // Home de novo: fecha tudo
        super.onNewIntent(i);
        openDrawer(false); openGallery(false); edit(false);
    }

    @Override public void onBackPressed() {
        if (gallery.getVisibility() == View.VISIBLE) openGallery(false);
        else if (editing) edit(false);
        else openDrawer(false);  // tela inicial não sai com o voltar
    }

    // ---------------- widgets ----------------

    /** Coloca de volta os widgets salvos e o lugar do cartão. */
    void restore() {
        layer.removeAllViews();
        layer.addView(new Cell(CARD, null));
        try {
            JSONArray a = new JSONArray(getSharedPreferences("mesa", 0).getString("widgets", "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                int id = o.getInt("id");
                if (o.has("k")) {  // widget da própria Mesa
                    Cell t = new Cell(id, new Tile(this, o.getString("k")));
                    layer.addView(t);
                    t.place(o.getInt("x"), o.getInt("y"), o.getInt("w"), o.getInt("h"));
                    continue;
                }
                AppWidgetProviderInfo info = awm.getAppWidgetInfo(id);
                if (info == null) { host.deleteAppWidgetId(id); continue; }  // app desinstalado
                Cell c = new Cell(id, host.createView(getApplicationContext(), id, info));
                layer.addView(c);
                c.place(o.getInt("x"), o.getInt("y"), o.getInt("w"), o.getInt("h"));
            }
        } catch (Exception e) { android.util.Log.e("Mesa", "widgets", e); }
        layoutCard();
    }

    void save() {
        JSONArray a = new JSONArray();
        for (int i = 0; i < layer.getChildCount(); i++) {
            Cell c = (Cell) layer.getChildAt(i);
            if (c.id == CARD) continue;
            try {
                JSONObject o = new JSONObject();
                if (c.getChildAt(0) instanceof Tile) o.put("k", ((Tile) c.getChildAt(0)).kind);
                a.put(o.put("id", c.id).put("x", (int) c.getX()).put("y", (int) c.getY())
                        .put("w", c.getLayoutParams().width).put("h", c.getLayoutParams().height));
            } catch (Exception ignored) { /* números sempre entram */ }
        }
        getSharedPreferences("mesa", 0).edit().putString("widgets", a.toString()).apply();
    }

    /** O "fantasma" do cartão fica onde o papel de parede desenha ele (só aparece no modo edição). */
    void layoutCard() {
        Rect r = Wall.card(this, root.getWidth(), root.getHeight());
        for (int i = 0; i < layer.getChildCount(); i++) {
            Cell c = (Cell) layer.getChildAt(i);
            if (c.id == CARD) c.place(r.left, r.top, r.width(), r.height());
        }
        layoutPins();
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

    /** Widget novo entra no meio da tela, no tamanho mínimo que o app pede. */
    void placeNew() {
        AppWidgetProviderInfo info = pending;
        pending = null;
        Cell c = new Cell(pendingId, host.createView(getApplicationContext(), pendingId, info));
        layer.addView(c);
        float k = cell();
        int w = (int) (Math.max(2, Math.ceil(info.minWidth / k)) * k), h = (int) (Math.max(2, Math.ceil(info.minHeight / k)) * k);
        c.place(snapX((root.getWidth() - w) / 2f), snapY((root.getHeight() - h) / 2f), w, h);
        save();
        edit(true);
    }

    /** Widget da própria Mesa: entra no meio, no tamanho dele em células. */
    void addTile(String kind) {
        openGallery(false);
        int id = -100;
        for (int i = 0; i < layer.getChildCount(); i++) id = Math.min(id, ((Cell) layer.getChildAt(i)).id - 1);
        int[] sz = Tile.CELLS[java.util.Arrays.asList(Tile.KINDS).indexOf(kind)];
        float k = cell();
        int w = (int) (sz[0] * k), h = (int) (sz[1] * k);
        Cell c = new Cell(id, new Tile(this, kind));
        layer.addView(c);
        c.place(snapX((root.getWidth() - w) / 2f), snapY((root.getHeight() - h) / 2f), w, h);
        save();
        edit(true);
    }

    void remove(Cell c) {
        if (c.id >= 0) host.deleteAppWidgetId(c.id);
        layer.removeView(c);
        save();
    }

    void edit(boolean on) {
        if (on == editing) return;
        editing = on;
        if (on) { openDrawer(false); root.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); }
        bar.setVisibility(on ? View.VISIBLE : View.GONE);
        grid.animate().alpha(on ? 1 : 0).setDuration(200).start();
        for (int i = 0; i < layer.getChildCount(); i++) layer.getChildAt(i).invalidate();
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

    /** Um item solto na tela: widget de outro app, ou o lugar do cartão da Mesa (CARD). */
    class Cell extends FrameLayout {
        final int id;
        final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG), dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        final int slop = ViewConfiguration.get(Home.this).getScaledTouchSlop();
        float downX, downY, sx, sy, sw, sh;
        int mode;  // 0 nada, 1 mover, 2 esticar
        boolean longFired;
        // segurou: entra no modo edição e já sai arrastando sem precisar soltar
        final Runnable longPress = () -> { longFired = true; sx = getX(); sy = getY(); sw = getWidth(); sh = getHeight(); mode = 1; bringToFront(); edit(true); };

        Cell(int id, View v) {
            super(Home.this);
            this.id = id;
            setWillNotDraw(false);
            line.setStyle(Paint.Style.STROKE); line.setStrokeWidth(dp(2)); line.setColor(0xB3FFFFFF);
            dot.setColor(Color.WHITE);
            if (v != null) { if (v instanceof AppWidgetHostView) v.setPadding(0, 0, 0, 0); addView(v, new LayoutParams(-1, -1)); }
        }

        void place(int x, int y, int w, int h) {
            int W = root.getWidth(), H = root.getHeight();
            w = Math.min(w, W); h = Math.min(h, H);
            setLayoutParams(new FrameLayout.LayoutParams(w, h));
            setX(Math.max(0, Math.min(x, W - w)));
            setY(Math.max(0, Math.min(y, H - h)));
            if (getChildAt(0) instanceof AppWidgetHostView) {
                float d = getResources().getDisplayMetrics().density;
                ((AppWidgetHostView) getChildAt(0)).updateAppWidgetSize(null, (int) (w / d), (int) (h / d), (int) (w / d), (int) (h / d));
            }
        }

        @Override public boolean dispatchTouchEvent(MotionEvent e) {
            if (id == CARD && !editing) return false;  // o cartão é tocado pela tela (botões, abrir a Mesa)
            return super.dispatchTouchEvent(e);
        }

        /** Segurar em cima de um widget também entra no modo edição (o widget não recebe o toque). */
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
            float rx = e.getRawX(), ry = e.getRawY();
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = rx; downY = ry; sx = getX(); sy = getY(); sw = getWidth(); sh = getHeight();
                    float lx = e.getX(), ly = e.getY(), hit = dp(40);
                    if (id != CARD && lx < hit && ly < hit) { remove(this); return true; }
                    mode = lx > sw - hit && ly > sh - hit ? 2 : 1;
                    getParent().requestDisallowInterceptTouchEvent(true);
                    bringToFront();
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = rx - downX, dy = ry - downY;
                    if (mode == 1) { setX(sx + dx); setY(sy + dy); }
                    else if (mode == 2) {
                        int w = (int) Math.max(dp(id == CARD ? 400 : 100), sw + dx);
                        int h = id == CARD ? w * 300 / 1168 : (int) Math.max(dp(60), sh + dy);
                        ViewGroup.LayoutParams lp = getLayoutParams();
                        lp.width = w; lp.height = h;
                        setLayoutParams(lp);
                    }
                    if (id == CARD) cardLive();
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    // gruda na grade (os pontinhos): posição e tamanho em células
                    int nw = snapLen(getLayoutParams().width);
                    place(snapX(getX()), snapY(getY()), nw, id == CARD ? nw * 300 / 1168 : snapLen(getLayoutParams().height));
                    if (id == CARD) { cardLive(); getSharedPreferences("mesa", 0).edit().putLong("cardV", System.currentTimeMillis()).apply(); layoutPins(); }
                    else save();
                    mode = 0;
                    return true;
            }
            return true;
        }

        /** O papel de parede lê isso a cada quadro: o cartão segue o dedo. */
        void cardLive() {
            getSharedPreferences("mesa", 0).edit().putInt("cardX", (int) getX()).putInt("cardY", (int) getY())
                    .putInt("cardW", getLayoutParams().width).apply();
        }

        @Override protected void dispatchDraw(Canvas cv) {
            super.dispatchDraw(cv);
            if (!editing) return;
            float r = dp(22), w = getWidth(), h = getHeight(), in = dp(2);
            cv.drawRoundRect(new RectF(in, in, w - in, h - in), r, r, line);
            cv.drawCircle(w - dp(14), h - dp(14), dp(9), dot);  // esticar
            if (id != CARD) {  // tirar
                cv.drawCircle(dp(16), dp(16), dp(12), dot);
                Paint x = new Paint(Paint.ANTI_ALIAS_FLAG);
                x.setColor(0xFF0B0B0D); x.setStrokeWidth(dp(2)); x.setStrokeCap(Paint.Cap.ROUND);
                float c = dp(16), d = dp(5);
                cv.drawLine(c - d, c - d, c + d, c + d, x); cv.drawLine(c + d, c - d, c - d, c + d, x);
            }
        }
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
        for (Map.Entry<String, List<AppWidgetProviderInfo>> g : groups.entrySet()) {
            String pkg = g.getKey();
            boolean open = pkg.equals(openApp);
            LinearLayout head = new LinearLayout(this);
            head.setGravity(Gravity.CENTER_VERTICAL);
            head.setPadding(dp(18), dp(14), dp(22), dp(14));
            head.setBackground(glass(dp(18)));
            ImageView ic = new ImageView(this);
            try { ic.setImageDrawable(getPackageManager().getApplicationIcon(pkg)); } catch (Exception ignored) { /* sem ícone */ }
            head.addView(ic, new LinearLayout.LayoutParams(dp(40), dp(40)));
            TextView n = text(pkg.equals(getPackageName()) ? "Mesa" : app(g.getValue().get(0)), 18, Color.WHITE);
            n.setPadding(dp(16), 0, 0, 0);
            head.addView(n, new LinearLayout.LayoutParams(0, -2, 1));
            int c = g.getValue().size() + (pkg.equals(getPackageName()) ? Tile.KINDS.length : 0);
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
                LinearLayout box = new LinearLayout(this);
                box.setOrientation(LinearLayout.VERTICAL);
                FrameLayout pv = new FrameLayout(this);
                pv.setBackground(glass(dp(22)));
                pv.setPadding(dp(14), dp(14), dp(14), dp(14));
                pv.addView(new Tile(this, kd), new FrameLayout.LayoutParams(-1, -1));
                box.addView(pv, new LinearLayout.LayoutParams(-1, dp(190)));
                TextView tn = text(Tile.name(kd), 15, Color.WHITE);
                tn.setPadding(dp(4), dp(10), dp(4), 0);
                box.addView(tn);
                TextView ts = text("Mesa · ao vivo", 13, 0x8CFFFFFF);
                ts.setPadding(dp(4), 0, dp(4), 0);
                box.addView(ts);
                box.setOnClickListener(v -> addTile(kd));
                // a prévia não pega o toque (senão o play tocaria a música)
                pv.getChildAt(0).setEnabled(false);
                pv.getChildAt(0).setClickable(false);
                LinearLayout.LayoutParams tl = new LinearLayout.LayoutParams(dp(300), -2);
                tl.rightMargin = dp(20);
                row.addView(box, tl);
            }
            for (AppWidgetProviderInfo info : g.getValue()) {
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

    // ---------------- cartão, atalhos, gaveta ----------------

    /** Toque no cartão (o papel de parede só desenha): os botões mandam o comando; o resto abre a Mesa. */
    void tap(float x, float y) {
        if (drawer.getVisibility() == View.VISIBLE) return;
        Rect r0 = Wall.card(this, root.getWidth(), root.getHeight());
        Mesa.St s = Mesa.latest;
        if (s == null || !r0.contains((int) x, (int) y)) return;
        int W = r0.width(), H = r0.height();
        float cx = x - r0.left, cy = y - r0.top;
        if (!s.idle) {
            Draw d = new Draw(this, new Canvas(Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)), W, H, Mesa.latestCor);
            d.render(s);
            int[] r = d.buttons;
            if (cx >= r[0] && cx <= r[2] && cy >= r[1] && cy <= r[3]) {
                int third = Math.min(2, (int) ((cx - r[0]) * 3 / (r[2] - r[0])));
                String a = (s.fromTab ? "t:" : "") + new String[]{"prev", "toggle", "next"}[third];
                root.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                new Thread(() -> Mesa.update(getApplicationContext(), a, false), "mesa-cmd").start();
                return;
            }
        }
        try { Mesa.open(this).send(); } catch (Exception ignored) { /* Mesa não instalada no tablet */ }
    }

    static String key(ResolveInfo r) { return r.activityInfo.packageName + "/" + r.activityInfo.name; }

    void launch(String k) {
        String[] p = k.split("/", 2);
        try {
            startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                    .setClassName(p[0], p[1]).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception e) { android.widget.Toast.makeText(this, "App não encontrado", android.widget.Toast.LENGTH_SHORT).show(); }
    }

    /** Segurar um app na gaveta fixa/desfixa ele embaixo do cartão (até 8). */
    void pin(String k, String name) {
        SharedPreferences sp = getSharedPreferences("mesa", 0);
        List<String> l = new ArrayList<>(java.util.Arrays.asList(sp.getString("pins", "").split(",")));
        l.remove("");
        boolean had = l.remove(k);
        if (!had) { if (l.size() >= 8) l.remove(0); l.add(k); }
        sp.edit().putString("pins", String.join(",", l)).apply();
        drawer.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
        android.widget.Toast.makeText(this, name + (had ? " saiu da tela inicial" : " fixado na tela inicial"), android.widget.Toast.LENGTH_SHORT).show();
        layoutPins();
    }

    void layoutPins() {
        SharedPreferences sp = getSharedPreferences("mesa", 0);
        pins.removeAllViews();
        if (sp.getBoolean("atalhos", true)) for (String k : sp.getString("pins", "").split(",")) {
            if (k.isEmpty()) continue;
            String[] p = k.split("/", 2);
            Drawable ic;
            try { ic = getPackageManager().getActivityIcon(new android.content.ComponentName(p[0], p[1])); }
            catch (Exception e) { continue; }  // desinstalado
            ImageView iv = new ImageView(this);
            iv.setImageDrawable(ic);
            iv.setOnClickListener(v -> launch(k));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(52), dp(52));
            lp.leftMargin = lp.rightMargin = dp(8);
            pins.addView(iv, lp);
        }
        pins.setVisibility(pins.getChildCount() > 0 ? View.VISIBLE : View.GONE);
        Rect r = Wall.card(this, root.getWidth(), root.getHeight());
        pins.setTranslationY(r.bottom + dp(28));
    }

    void openDrawer(boolean open) {
        if (open == (drawer.getVisibility() == View.VISIBLE)) return;
        gear.setVisibility(open ? View.VISIBLE : View.GONE);
        if (open) {
            drawer.setVisibility(View.VISIBLE);
            drawer.setAlpha(0); drawer.setTranslationY(dp(60));
            // widgets ao vivo (relógio, vinil) param de desenhar escondidos atrás da gaveta: rolagem lisa
            drawer.animate().alpha(1).translationY(0).setDuration(220)
                    .withEndAction(() -> { layer.setVisibility(View.INVISIBLE); pins.setAlpha(0); Wall.hold = true; }).start();
        } else {
            layer.setVisibility(View.VISIBLE); pins.setAlpha(1); Wall.hold = false;
            drawer.animate().alpha(0).translationY(dp(60)).setDuration(180).withEndAction(() -> drawer.setVisibility(View.GONE)).start();
        }
    }

    void load() {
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
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(radius); g.setColor(0x380E0E12); g.setStroke(dp(1), 0x33FFFFFF);
        return g;
    }

    TextView pill(String t, View.OnClickListener l) {
        TextView v = text(t, 15, Color.WHITE);
        v.setPadding(dp(20), dp(10), dp(20), dp(10));
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(22)); g.setColor(0x40FFFFFF);
        v.setBackground(g);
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
