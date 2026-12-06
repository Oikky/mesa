package com.mesa.widget;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.BaseAdapter;
import android.widget.FrameLayout;
import android.widget.GridView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;

/**
 * Tela inicial da Mesa: só o papel de parede (que já desenha o cartão animado) e, puxando pra cima,
 * a gaveta com os apps. Tocar nos botões do cartão manda o comando; no resto do cartão abre a Mesa.
 */
public class Home extends Activity {
    FrameLayout root;
    GridView drawer;
    LinearLayout pins;
    TextView update, gear;
    final List<ResolveInfo> apps = new ArrayList<>();

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Window w = getWindow();
        w.setDecorFitsSystemWindows(false);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        root = new FrameLayout(this);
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
        // atalhos fixados: vidro embaixo do cartão
        pins = new LinearLayout(this);
        pins.setGravity(Gravity.CENTER);
        pins.setPadding(dp(14), dp(10), dp(14), dp(10));
        android.graphics.drawable.GradientDrawable g0 = new android.graphics.drawable.GradientDrawable();
        g0.setCornerRadius(dp(28)); g0.setColor(0x380E0E12); g0.setStroke(dp(1), 0x33FFFFFF);
        pins.setBackground(g0);
        root.addView(pins, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL));
        update = pill("Atualização do app");
        update.setOnClickListener(v -> Ajustes.download(this));
        root.addView(update, new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.END));
        root.addView(drawer, new FrameLayout.LayoutParams(-1, -1));
        gear = pill("Ajustes");
        gear.setOnClickListener(v -> startActivity(new Intent(this, Ajustes.class)));
        gear.setVisibility(View.GONE);
        root.addView(gear, new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.END));
        setContentView(root);

        GestureDetector g = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent e) { return true; }
            @Override public boolean onSingleTapUp(MotionEvent e) { tap(e.getX(), e.getY()); return true; }
            @Override public void onLongPress(MotionEvent e) {
                root.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS);
                startActivity(new Intent(Home.this, Ajustes.class));
            }
            @Override public boolean onFling(MotionEvent a, MotionEvent e, float vx, float vy) {
                if (vy < -800 && Math.abs(vy) > Math.abs(vx)) openDrawer(true);
                return true;
            }
        });
        root.setOnTouchListener((v, e) -> g.onTouchEvent(e));
        // gaveta: puxar pra baixo no topo da lista fecha
        GestureDetector gd = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onFling(MotionEvent a, MotionEvent e, float vx, float vy) {
                if (vy > 800 && !drawer.canScrollVertically(-1)) { openDrawer(false); return true; }
                return false;
            }
        });
        drawer.setOnTouchListener((v, e) -> { gd.onTouchEvent(e); return false; });
    }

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
    }

    TextView pill(String t) {
        TextView v = new TextView(this);
        v.setText(t); v.setTextColor(Color.WHITE); v.setTextSize(14);
        v.setPadding(dp(16), dp(8), dp(16), dp(8));
        android.graphics.drawable.GradientDrawable g = new android.graphics.drawable.GradientDrawable();
        g.setCornerRadius(dp(20)); g.setColor(0x33FFFFFF);
        v.setBackground(g);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.END);
        v.setLayoutParams(lp);
        v.setTranslationX(-dp(28)); v.setTranslationY(dp(44));
        return v;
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
        drawer.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS);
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
        int[] sz = Wall.size(this, root.getWidth());
        int H = Math.min(sz[1], sz[0] * 300 / 1168);
        pins.setTranslationY(Wall.top(this, sz[1], root.getHeight()) + (sz[1] + H) / 2f + dp(28));
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); openDrawer(false); }  // Home de novo: fecha a gaveta

    @Override public void onBackPressed() { openDrawer(false); }  // tela inicial não sai com o voltar

    void openDrawer(boolean open) {
        if (open == (drawer.getVisibility() == View.VISIBLE)) return;
        gear.setVisibility(open ? View.VISIBLE : View.GONE);
        if (open) {
            drawer.setVisibility(View.VISIBLE);
            drawer.setAlpha(0); drawer.setTranslationY(dp(60));
            drawer.animate().alpha(1).translationY(0).setDuration(220).start();
        } else {
            drawer.animate().alpha(0).translationY(dp(60)).setDuration(180).withEndAction(() -> drawer.setVisibility(View.GONE)).start();
        }
    }

    void load() {
        Intent i = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> l = getPackageManager().queryIntentActivities(i, 0);
        l.sort((a, b) -> label(a).compareToIgnoreCase(label(b)));
        apps.clear();
        apps.addAll(l);
        ((BaseAdapter) drawer.getAdapter()).notifyDataSetChanged();
    }

    String label(ResolveInfo r) { return r.loadLabel(getPackageManager()).toString(); }

    /** Mesma conta do papel de parede (Wall.card): onde o cartão está e onde ficam os botões. */
    void tap(float x, float y) {
        if (drawer.getVisibility() == View.VISIBLE) return;
        int sw = root.getWidth();
        int[] sz = Wall.size(this, sw);
        int W = sz[0], full = sz[1];
        Mesa.St s = Mesa.latest;
        if (s == null) return;
        int H = Math.min(full, W * 300 / 1168), top = Wall.top(this, full, root.getHeight()) + (full - H) / 2, left = (sw - W) / 2;
        float cx = x - left, cy = y - top;
        if (cx < 0 || cy < 0 || cx > W || cy > H) return;
        if (!s.idle) {
            Draw d = new Draw(this, new Canvas(Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)), W, H, Mesa.latestCor);
            d.render(s);
            int[] r = d.buttons;
            if (cx >= r[0] && cx <= r[2] && cy >= r[1] && cy <= r[3]) {
                int third = Math.min(2, (int) ((cx - r[0]) * 3 / (r[2] - r[0])));
                String a = (s.fromTab ? "t:" : "") + new String[]{"prev", "toggle", "next"}[third];
                root.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY);
                new Thread(() -> Mesa.update(getApplicationContext(), a, false), "mesa-cmd").start();
                return;
            }
        }
        try { Mesa.open(this).send(); } catch (Exception ignored) { /* Mesa não instalada no tablet */ }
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
                TextView t = new TextView(Home.this);
                t.setTextColor(0xE6FFFFFF);
                t.setTextSize(13);
                t.setSingleLine();
                t.setEllipsize(android.text.TextUtils.TruncateAt.END);
                t.setGravity(Gravity.CENTER);
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
                lp.topMargin = dp(8);
                box.addView(t, lp);
            }
            ResolveInfo r = apps.get(i);
            Drawable ic = r.loadIcon(getPackageManager());
            ((ImageView) box.getChildAt(0)).setImageDrawable(ic);
            ((TextView) box.getChildAt(1)).setText(label(r));
            return box;
        }
    }
}
