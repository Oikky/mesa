package com.mesa.widget;

import android.Manifest;
import android.app.Activity;
import android.app.WallpaperManager;
import android.app.role.RoleManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;

/**
 * Ajustes do app: endereço da Mesa no PC, permissões (uma por linha, com ✓), visual do cartão e
 * atualização. Abre segurando na tela inicial, pelo ícone de engrenagem da gaveta ou pelo link
 * mesa://config?base=... da página /app do PC.
 */
public class Ajustes extends Activity {
    LinearLayout col;
    SharedPreferences sp;
    TextView status;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        sp = getSharedPreferences("mesa", 0);
        link(getIntent());
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); link(i); }

    /** mesa://config?base=https://pc.ts.net:10443 — vem do botão "Configurar" da página /app. */
    void link(Intent i) {
        Uri u = i == null ? null : i.getData();
        String base = u == null ? null : u.getQueryParameter("base");
        if (base != null && base.matches("https?://[^\\s/]+")) { sp.edit().putString("base", base).apply(); Mesa.refresh(this); }
    }

    @Override protected void onResume() { super.onResume(); build(); }

    void build() {
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(0xFF0B0B0D);
        col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(48), dp(40), dp(48), dp(60));
        sv.addView(col);
        setContentView(sv);
        getWindow().setStatusBarColor(0xFF0B0B0D);

        TextView h = text("Ajustes da Mesa", 30, Color.WHITE);
        h.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        col.addView(h);

        section("PC");
        EditText ed = new EditText(this);
        ed.setText(Mesa.base(this));
        ed.setHint("https://seu-pc.ts.net:10443");
        ed.setTextColor(Color.WHITE); ed.setHintTextColor(0x66FFFFFF);
        ed.setInputType(InputType.TYPE_TEXT_VARIATION_URI); ed.setSingleLine();
        ed.setImeOptions(EditorInfo.IME_ACTION_DONE);
        col.addView(ed);
        status = text("", 14, 0x99FFFFFF);
        Button test = button("Salvar e testar");
        test.setOnClickListener(v -> {
            String s = ed.getText().toString().trim().replaceAll("/+$", "");
            sp.edit().putString("base", s).apply();
            test(s);
        });
        col.addView(test);
        col.addView(status);
        if (!Mesa.base(this).isEmpty()) test(Mesa.base(this));

        section("Permissões");
        perm("Ver o que toca no tablet", "Acesso a notificações (só lê a música e os controles)", listener(),
                () -> startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                        .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(this, Listener.class).flattenToString())));
        perm("Bateria dos fones", "Dispositivos Bluetooth por perto", checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED,
                () -> requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, 1));
        perm("Papel de parede animado", "Mesa · Brilho (o cartão animado mora nele)", Wall.active(this),
                () -> startActivity(new Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
                        .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, new ComponentName(this, Wall.class))));
        RoleManager rm = getSystemService(RoleManager.class);
        perm("Tela inicial da Mesa", "Sem o dock do launcher; puxar pra cima abre os apps", rm.isRoleHeld(RoleManager.ROLE_HOME),
                () -> startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_HOME), 2));

        section("Visual");
        choice("Relógio", "relogio", new String[]{"branco", "cor"}, new String[]{"Branco", "Cor da música"});
        choice("Cartão", "cartao", new String[]{"vidro", "limpo"}, new String[]{"Vidro", "Sem fundo"});
        choice("Posição", "posicao", new String[]{"cima", "meio"}, new String[]{"Em cima", "No meio"});
        choice("Brilho do fundo", "brilho", new String[]{"0", "1", "2"}, new String[]{"Fraco", "Médio", "Forte"});
        toggle("Vinil saindo da capa", "vinil");
        toggle("Baterias quando nada toca", "aneis");
        toggle("Atalhos fixados embaixo do cartão", "atalhos");
        col.addView(text("Fixar um app: segure ele na gaveta (puxar pra cima na tela inicial).", 13, 0x80FFFFFF));

        section("App");
        int mine = version(), pc = sp.getInt("apk", 0);
        col.addView(text("Versão " + mine + (pc > mine ? " · tem a " + pc + " no PC" : ""), 15, 0xB3FFFFFF));
        if (pc > mine) {
            Button up = button("Baixar atualização");
            up.setOnClickListener(v -> download(this));
            col.addView(up);
        }
    }

    static void download(android.content.Context c) {
        c.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Mesa.base(c) + "/app/mesa.apk")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }

    int version() {
        try { return (int) getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode(); }
        catch (Exception e) { return 0; }
    }

    boolean listener() {
        String s = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        return s != null && s.contains(getPackageName());
    }

    void test(String base) {
        status.setText("Testando…");
        new Thread(() -> {
            String r;
            try { if (Mesa.fetchPc(this, null) == null) throw new Exception(); r = "✓ Conectado"; Mesa.refresh(this); }
            catch (Exception e) { r = base.isEmpty() ? "Sem endereço: só mostra o que toca no tablet" : "Não respondeu (Mesa ligada no PC? Tailscale ligado aqui?)"; }
            String fr = r;
            runOnUiThread(() -> status.setText(fr));
        }).start();
    }

    void section(String t) {
        TextView v = text(t.toUpperCase(), 13, 0x80FFFFFF);
        v.setLetterSpacing(.08f);
        v.setPadding(0, dp(34), 0, dp(10));
        col.addView(v);
    }

    void perm(String title, String sub, boolean ok, Runnable fix) {
        LinearLayout r = row();
        LinearLayout t = new LinearLayout(this);
        t.setOrientation(LinearLayout.VERTICAL);
        t.addView(text(title, 17, Color.WHITE));
        t.addView(text(sub, 13, 0x80FFFFFF));
        r.addView(t, new LinearLayout.LayoutParams(0, -2, 1));
        TextView s = text(ok ? "✓" : "Ligar", 16, ok ? 0xFF7CE0A0 : Color.WHITE);
        r.addView(s);
        if (!ok) r.setOnClickListener(v -> fix.run());
        col.addView(r);
    }

    void choice(String title, String key, String[] vals, String[] labels) {
        LinearLayout r = row();
        r.addView(text(title, 17, Color.WHITE), new LinearLayout.LayoutParams(0, -2, 1));
        String cur = sp.getString(key, vals[vals.length > 2 ? 1 : 0]);
        for (int i = 0; i < vals.length; i++) {
            String v = vals[i];
            TextView b = text(labels[i], 15, v.equals(cur) ? 0xFF0B0B0D : Color.WHITE);
            b.setPadding(dp(16), dp(8), dp(16), dp(8));
            GradientDrawable bg = new GradientDrawable();
            bg.setCornerRadius(dp(20));
            bg.setColor(v.equals(cur) ? Color.WHITE : 0x1AFFFFFF);
            b.setBackground(bg);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
            lp.leftMargin = dp(8);
            b.setOnClickListener(x -> { sp.edit().putString(key, v).putLong("optV", System.currentTimeMillis()).apply(); Mesa.refresh(this); build(); });
            r.addView(b, lp);
        }
        col.addView(r);
    }

    void toggle(String title, String key) {
        LinearLayout r = row();
        r.addView(text(title, 17, Color.WHITE), new LinearLayout.LayoutParams(0, -2, 1));
        Switch s = new Switch(this);
        s.setChecked(sp.getBoolean(key, true));
        s.setOnCheckedChangeListener((x, on) -> { sp.edit().putBoolean(key, on).putLong("optV", System.currentTimeMillis()).apply(); Mesa.refresh(this); });
        r.addView(s);
        col.addView(r);
    }

    LinearLayout row() {
        LinearLayout r = new LinearLayout(this);
        r.setGravity(Gravity.CENTER_VERTICAL);
        r.setPadding(dp(20), dp(16), dp(20), dp(16));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(16));
        bg.setColor(0x12FFFFFF);
        r.setBackground(bg);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.bottomMargin = dp(8);
        r.setLayoutParams(lp);
        return r;
    }

    Button button(String t) {
        Button b = new Button(this);
        b.setText(t);
        b.setAllCaps(false);
        b.setTextColor(0xFF0B0B0D);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(14));
        bg.setColor(Color.WHITE);
        b.setBackground(bg);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, dp(48));
        lp.topMargin = dp(10);
        b.setLayoutParams(lp);
        b.setPadding(dp(22), 0, dp(22), 0);
        return b;
    }

    TextView text(String t, float sp, int color) {
        TextView v = new TextView(this);
        v.setText(t); v.setTextSize(sp); v.setTextColor(color);
        return v;
    }

    int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }
}
