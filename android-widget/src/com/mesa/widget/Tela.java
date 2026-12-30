package com.mesa.widget;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Insets;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.util.Collections;

/**
 * A Mesa em tela cheia por dentro deste app. Pelo Chrome (WebAPK), puxar a barra do Android empurrava a página
 * 39 px pra baixo, e às vezes ficava assim (medido em 28/12/2026): aqui as barras passam por cima.
 * mesa-app://som abre o painel do som do tablet.
 * A página pede a trava com mesa-app://trava?on=1 e recebe o estado em window.mesaTrava(true|false).
 */
public class Tela extends Activity {
    private WebView web;
    private FrameLayout raiz;
    private ValueCallback<Uri[]> escolha;
    private String host = "";
    private boolean falhou;
    private android.app.Dialog som;  // painel do som do tablet (Som.java)

    /** Só pelo Tailscale: o certificado próprio da Mesa (endereço de IP) o WebView recusa. */
    static boolean serve(Context c) {
        String h = Uri.parse(Mesa.base(c)).getHost();
        return h != null && h.endsWith(".ts.net");
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (!serve(this)) { startActivity(new Intent(this, Ajustes.class)); finish(); return; }
        host = Uri.parse(Mesa.base(this)).getHost();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        getWindow().setDecorFitsSystemWindows(false);
        raiz = new FrameLayout(this);
        raiz.setBackgroundColor(0xff111112);
        // o tamanho não segue as barras do Android, só o teclado (pra não cobrir o campo que está sendo escrito)
        raiz.setOnApplyWindowInsetsListener((v, in) -> {
            Insets t = in.getInsets(WindowInsets.Type.ime());
            v.setPadding(0, 0, 0, t.bottom);
            return WindowInsets.CONSUMED;
        });
        raiz.addOnLayoutChangeListener((v, l, t, r, bt, ol, ot, or, ob) -> gestos());
        setContentView(raiz);
        monta();
    }

    @SuppressWarnings("SetJavaScriptEnabled")
    private void monta() {
        web = new WebView(this);
        web.setBackgroundColor(0xff111112);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);  // o vídeo do YouTube acompanha o do PC sozinho
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " MesaApp/18");
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);  // player do YouTube
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!r.isForMainFrame()) return false;
                if ("mesa-app".equals(u.getScheme())) {
                    if ("trava".equals(u.getHost())) trava("1".equals(u.getQueryParameter("on")));
                    else if ("som".equals(u.getHost()) && (som == null || !som.isShowing())) som = Som.abre(Tela.this, true);
                    return true;
                }
                if (host.equals(u.getHost())) return false;
                if ("https".equals(u.getScheme()) || "http".equals(u.getScheme()))
                    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { /* sem navegador */ }
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                // PC desligado ou Tailscale acordando: tela preta e tenta de novo até abrir
                falhou = true;
                v.setVisibility(View.INVISIBLE);
                v.postDelayed(() -> { if (v == web) { falhou = false; v.reload(); } }, 3000);
            }
            @Override public void onPageFinished(WebView v, String url) {
                if (!falhou) v.setVisibility(View.VISIBLE);
                avisa();
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                raiz.removeView(v);
                v.destroy();
                monta();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (escolha != null) escolha.onReceiveValue(null);
                escolha = cb;
                try { startActivityForResult(p.createIntent(), 1); }
                catch (Exception e) { escolha = null; return false; }
                return true;
            }
        });
        raiz.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(Mesa.base(this) + "/");
    }

    @Override protected void onActivityResult(int req, int res, Intent d) {
        if (req != 1 || escolha == null) return;
        escolha.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, d));
        escolha = null;
    }

    // ---------------- trava ----------------

    private boolean travada() {
        return getSystemService(ActivityManager.class).getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE;
    }

    /** Fixação de tela do Android: a barra de cima não desce e voltar/início não saem daqui. */
    private void trava(boolean on) {
        try { if (on) startLockTask(); else stopLockTask(); }
        catch (Exception e) { android.util.Log.i("Mesa", "trava: " + e); }
    }

    // o Android fixa só depois do "Entendi", e a pessoa pode soltar pelo gesto dele: nenhum dos dois avisa o app
    private boolean era;
    private final Runnable olha = new Runnable() {
        @Override public void run() {
            if (travada() != era) { era = travada(); esconde(); avisa(); }
            raiz.postDelayed(this, 700);
        }
    };

    @Override protected void onResume() {
        super.onResume();
        if (raiz == null) return;
        raiz.removeCallbacks(olha);
        raiz.post(olha);
    }

    private void esconde() {
        WindowInsetsController c = getWindow().getInsetsController();
        if (c == null) return;
        c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.show(WindowInsets.Type.systemBars());  // fixar mostra as barras por conta dele: sem o show antes, o hide não faz nada
        c.hide(WindowInsets.Type.systemBars());
    }

    private void avisa() {
        gestos();
        if (web != null) web.evaluateJavascript("window.mesaTrava&&mesaTrava(" + travada() + ")", null);
    }

    /** Travada, as bordas também são da Mesa: sem a seta de voltar aparecendo no meio de um gesto. */
    private void gestos() {
        raiz.setSystemGestureExclusionRects(travada()
                ? Collections.singletonList(new Rect(0, 0, raiz.getWidth(), raiz.getHeight())) : Collections.emptyList());
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { if (!travada()) moveTaskToBack(true); }

    @Override public void onWindowFocusChanged(boolean foco) {
        super.onWindowFocusChanged(foco);
        if (!foco || raiz == null) return;
        esconde();
        avisa();
    }

    @Override protected void onPause() { super.onPause(); if (raiz != null) raiz.removeCallbacks(olha); CookieManager.getInstance().flush(); }

    @Override protected void onDestroy() { if (som != null) som.dismiss(); if (web != null) web.destroy(); super.onDestroy(); }
}
