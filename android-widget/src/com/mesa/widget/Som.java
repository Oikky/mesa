package com.mesa.widget;

import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.AudioRecordingConfiguration;
import android.media.MediaRouter2;
import android.os.Build;
import android.provider.Settings;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * O som do próprio tablet (nada a ver com o do PC): por onde sai, volumes e microfone. Serve o widget "Som do
 * tablet" (Tile) e o painel que abre por cima da tela inicial e da Mesa (mesa-app://som).
 * O Android não deixa um app trocar a saída dos outros: quem troca é a janela "Saída de mídia" dele, que abrimos
 * daqui. O microfone de cada app também é o Android que escolhe; o que dá pra fazer é mutar pra todos.
 */
class Som {
    private Som() { }

    static AudioManager am(Context c) { return c.getSystemService(AudioManager.class); }

    // ---------------- saída ----------------

    /** Nome da saída, ou null se não for uma saída de música (telefone, canal de chamada do fone etc.). */
    static String saida(AudioDeviceInfo d) {
        switch (d.getType()) {
            case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER: return "Alto-falantes do tablet";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
            case AudioDeviceInfo.TYPE_WIRED_HEADPHONES: return "Fone com fio";
            case AudioDeviceInfo.TYPE_LINE_ANALOG:
            case AudioDeviceInfo.TYPE_LINE_DIGITAL: return "Saída de linha";
            case AudioDeviceInfo.TYPE_HDMI:
            case AudioDeviceInfo.TYPE_HDMI_ARC:
            case AudioDeviceInfo.TYPE_HDMI_EARC: return "HDMI";
            case AudioDeviceInfo.TYPE_USB_DEVICE:
            case AudioDeviceInfo.TYPE_USB_HEADSET:
            case AudioDeviceInfo.TYPE_USB_ACCESSORY:
            case AudioDeviceInfo.TYPE_DOCK: return nome(d, "Áudio USB");
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:
            case AudioDeviceInfo.TYPE_BLE_HEADSET:
            case AudioDeviceInfo.TYPE_BLE_SPEAKER:
            case AudioDeviceInfo.TYPE_HEARING_AID: return nome(d, "Bluetooth");
            default: return null;
        }
    }

    static String nome(AudioDeviceInfo d, String padrao) {
        CharSequence n = d.getProductName();
        // sem nome próprio, o Android devolve o modelo do tablet
        return n == null || n.length() == 0 || Build.MODEL.contentEquals(n) ? padrao : n.toString();
    }

    static Set<String> saidas(Context c) {
        Set<String> l = new LinkedHashSet<>();
        for (AudioDeviceInfo d : am(c).getDevices(AudioManager.GET_DEVICES_OUTPUTS)) { String n = saida(d); if (n != null) l.add(n); }
        return l;
    }

    /** Por onde a música sai agora. Antes do Android 13 ninguém conta: vale a última conectada (a regra do Android). */
    static String saidaAtual(Context c) {
        if (Build.VERSION.SDK_INT >= 33) {
            AudioAttributes musica = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build();
            for (AudioDeviceInfo d : am(c).getAudioDevicesForAttributes(musica)) { String n = saida(d); if (n != null) return n; }
        }
        String fala = "Alto-falantes do tablet", ultima = fala;
        for (String n : saidas(c)) if (!n.equals(fala)) ultima = n;
        return ultima;
    }

    /** Abre a janela do Android que troca a saída (Android 14+); nos antigos, o painel de volume, que leva até ela. */
    static void troca(Activity a) {
        try {
            if (Build.VERSION.SDK_INT >= 34 && MediaRouter2.getInstance(a).showSystemOutputSwitcher()) return;
            a.startActivity(new Intent(Settings.Panel.ACTION_VOLUME));
        } catch (Exception e) {
            android.util.Log.i("Mesa", "saída: " + e);
            Toast.makeText(a, "O Android não abriu a troca de saída", Toast.LENGTH_SHORT).show();
        }
    }

    // ---------------- volume ----------------

    /** Põe o volume (na escala do Android). false: o Não perturbe não deixou. */
    static boolean volume(Context c, int canal, int v) {
        AudioManager m = am(c);
        try {
            if (m.getStreamVolume(canal) != v) m.setStreamVolume(canal, v, 0);
            return true;
        } catch (SecurityException e) { return false; }
    }

    // ---------------- microfone ----------------

    static boolean mudo(Context c) { return am(c).isMicrophoneMute(); }

    /** Muta ou libera pra todos os apps. Avisa se o Android não obedeceu. */
    static void mic(Context c) {
        boolean quero = !mudo(c);
        am(c).setMicrophoneMute(quero);
        if (mudo(c) != quero) Toast.makeText(c, "O Android não deixou mudar o microfone", Toast.LENGTH_SHORT).show();
    }

    static String entrada(AudioDeviceInfo d) {
        switch (d.getType()) {
            case AudioDeviceInfo.TYPE_BUILTIN_MIC: return "Microfone do tablet";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET: return "Fone com fio";
            case AudioDeviceInfo.TYPE_LINE_ANALOG:
            case AudioDeviceInfo.TYPE_LINE_DIGITAL: return "Entrada de linha";
            case AudioDeviceInfo.TYPE_USB_DEVICE:
            case AudioDeviceInfo.TYPE_USB_HEADSET:
            case AudioDeviceInfo.TYPE_USB_ACCESSORY: return nome(d, "Microfone USB");
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
            case AudioDeviceInfo.TYPE_BLE_HEADSET: return nome(d, "Bluetooth");
            default: return null;
        }
    }

    static Set<String> entradas(Context c) {
        Set<String> l = new LinkedHashSet<>();
        for (AudioDeviceInfo d : am(c).getDevices(AudioManager.GET_DEVICES_INPUTS)) { String n = entrada(d); if (n != null) l.add(n); }
        return l;
    }

    /** Os microfones que algum app está gravando agora. */
    static Set<String> gravando(Context c) {
        Set<String> l = new LinkedHashSet<>();
        for (AudioRecordingConfiguration r : am(c).getActiveRecordingConfigurations()) {
            String n = r.getAudioDevice() == null ? null : entrada(r.getAudioDevice());
            if (n != null) l.add(n);
        }
        return l;
    }

    // ---------------- painel ----------------

    static final int[] CANAIS = {AudioManager.STREAM_MUSIC, AudioManager.STREAM_VOICE_CALL, AudioManager.STREAM_NOTIFICATION, AudioManager.STREAM_ALARM};
    static final String[] NOMES = {"Mídia", "Chamada", "Notificações", "Alarme"};

    /** Abre o painel por cima da tela. Quem chama guarda o Dialog e fecha no onDestroy. cheia: a tela de trás esconde as barras do Android. */
    static Dialog abre(Activity a, boolean cheia) {
        Painel p = new Painel(a);
        p.mostra(cheia);
        return p;
    }

    private static class Painel extends Dialog {
        final Activity a;
        final float dens;
        final LinearLayout saidas, entradas;
        final TextView mic;
        final List<SeekBar> faders = new ArrayList<>();
        final List<TextView> valores = new ArrayList<>();
        SeekBar noDedo;
        String antes = "";
        final View raiz;
        // o volume muda pelos botões do tablet, o fone conecta e desconecta: relê enquanto está aberto
        final Runnable le = new Runnable() {
            @Override public void run() { atualiza(); raiz.postDelayed(this, 500); }
        };

        Painel(Activity a) {
            super(a, android.R.style.Theme_DeviceDefault_Dialog_NoActionBar);
            this.a = a;
            dens = a.getResources().getDisplayMetrics().density;
            LinearLayout box = new LinearLayout(a);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setPadding(dp(28), dp(24), dp(28), dp(24));

            LinearLayout topo = linha();
            topo.addView(texto("Som do tablet", 22, Color.WHITE), new LinearLayout.LayoutParams(0, -2, 1));
            topo.addView(tecla("Fechar", new Runnable() { @Override public void run() { dismiss(); } }));
            box.addView(topo);

            box.addView(secao("Saída"));
            saidas = new LinearLayout(a);
            saidas.setOrientation(LinearLayout.VERTICAL);
            box.addView(saidas);
            box.addView(tecla("Trocar saída", new Runnable() { @Override public void run() { troca(Painel.this.a); } }), larga());

            box.addView(secao("Volumes"));
            for (int i = 0; i < CANAIS.length; i++) box.addView(fader(i));

            box.addView(secao("Entrada"));
            entradas = new LinearLayout(a);
            entradas.setOrientation(LinearLayout.VERTICAL);
            box.addView(entradas);
            mic = tecla("", new Runnable() { @Override public void run() { mic(Painel.this.a); atualiza(); } });
            box.addView(mic, larga());
            TextView nota = texto("Quem escolhe o microfone é o Android: com um fone conectado, as chamadas usam o dele.", 13, 0x8CFFFFFF);
            nota.setPadding(0, dp(12), 0, 0);
            box.addView(nota);

            ScrollView rola = new ScrollView(a);
            GradientDrawable fundo = new GradientDrawable();
            fundo.setColor(0xFF161617); fundo.setCornerRadius(dp(22)); fundo.setStroke(dp(1), 0x26FFFFFF);
            rola.setBackground(fundo);
            rola.addView(box);
            raiz = rola;
            setContentView(rola);
            setCanceledOnTouchOutside(true);
        }

        @Override public void onDetachedFromWindow() { super.onDetachedFromWindow(); raiz.removeCallbacks(le); }

        void mostra(boolean cheia) {
            Window w = getWindow();
            w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            w.setDimAmount(.6f);
            w.setLayout(Math.min(dp(520), a.getResources().getDisplayMetrics().widthPixels - dp(32)), -2);
            // em cima da Mesa em tela cheia: sem pegar o foco ao abrir, senão as barras do Android aparecem
            if (cheia) w.addFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
            atualiza();
            show();
            if (cheia) {
                WindowInsetsController c = w.getInsetsController();
                if (c != null) {
                    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    c.hide(WindowInsets.Type.systemBars());
                }
                w.clearFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
            }
            raiz.postDelayed(le, 500);
        }

        void atualiza() {
            String agora = saidaAtual(a);
            Set<String> s = saidas(a), e = entradas(a), g = gravando(a);
            boolean m = mudo(a);
            // só remonta quando muda (refazer a cada leitura tiraria o toque do dedo)
            String chave = agora + s + e + g + m;
            if (!chave.equals(antes)) {
                antes = chave;
                saidas.removeAllViews();
                for (String n : s) saidas.addView(item(n, n.equals(agora), n.equals(agora) ? "em uso" : "disponível"));
                entradas.removeAllViews();
                for (String n : e) entradas.addView(item(n, g.contains(n), g.contains(n) ? "em uso" : "disponível"));
                mic.setText(m ? "Microfone mutado · tocar pra liberar" : "Mutar microfone");
                pinta(mic, m);
            }
            for (int i = 0; i < CANAIS.length; i++) {
                SeekBar b = faders.get(i);
                if (b == noDedo) continue;
                int v = am(a).getStreamVolume(CANAIS[i]);
                if (b.getProgress() != v) b.setProgress(v);
                valores.get(i).setText(pct(b));
            }
        }

        String pct(SeekBar b) { return Math.round(100f * b.getProgress() / Math.max(1, b.getMax())) + "%"; }

        View fader(int i) {
            int canal = CANAIS[i];
            LinearLayout l = linha();
            l.addView(texto(NOMES[i], 15, 0xFFDCDEE0), new LinearLayout.LayoutParams(dp(110), -2));
            SeekBar b = new SeekBar(a);
            b.setMax(am(a).getStreamMaxVolume(canal));
            b.setMin(am(a).getStreamMinVolume(canal));
            b.setProgress(am(a).getStreamVolume(canal));
            b.setProgressTintList(ColorStateList.valueOf(Color.WHITE));
            b.setThumbTintList(ColorStateList.valueOf(Color.WHITE));
            b.setContentDescription("Volume: " + NOMES[i]);
            TextView n = texto(pct(b), 14, 0x8CFFFFFF);
            n.setGravity(Gravity.END);
            n.setFontFeatureSettings("tnum");
            b.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
                boolean negou;
                @Override public void onProgressChanged(SeekBar s, int v, boolean dedo) {
                    n.setText(pct(s));
                    if (dedo && !volume(a, canal, v)) negou = true;
                }
                @Override public void onStartTrackingTouch(SeekBar s) { noDedo = s; negou = false; }
                @Override public void onStopTrackingTouch(SeekBar s) {
                    noDedo = null;
                    if (negou) Toast.makeText(a, "O Não perturbe do tablet não deixou mudar", Toast.LENGTH_SHORT).show();
                }
            });
            l.addView(b, new LinearLayout.LayoutParams(0, dp(48), 1));
            l.addView(n, new LinearLayout.LayoutParams(dp(52), -2));
            faders.add(b);
            valores.add(n);
            return l;
        }

        /** Um aparelho: LED branco aceso no que está em uso. Só informa; quem troca é o botão embaixo. */
        View item(String nome, boolean on, String estado) {
            LinearLayout l = linha();
            l.setPadding(0, dp(7), 0, dp(7));
            View led = new View(a);
            GradientDrawable o = new GradientDrawable();
            o.setShape(GradientDrawable.OVAL); o.setColor(on ? Color.WHITE : 0x2EFFFFFF);
            led.setBackground(o);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(8), dp(8));
            lp.rightMargin = dp(14);
            l.addView(led, lp);
            l.addView(texto(nome, 16, on ? Color.WHITE : 0xB3FFFFFF), new LinearLayout.LayoutParams(0, -2, 1));
            l.addView(texto(estado, 13, 0x8CFFFFFF));
            return l;
        }

        TextView secao(String t) {
            TextView v = texto(t, 13, 0x8CFFFFFF);
            v.setPadding(0, dp(22), 0, dp(6));
            return v;
        }

        TextView tecla(String t, final Runnable l) {
            TextView v = texto(t, 15, Color.WHITE);
            v.setGravity(Gravity.CENTER);
            v.setMinHeight(dp(48));
            v.setPadding(dp(20), 0, dp(20), 0);
            pinta(v, false);
            v.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View x) { x.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); l.run(); }
            });
            return v;
        }

        /** Tecla de borracha; ligada, fica clara como as da Mesa. */
        void pinta(TextView v, boolean on) {
            GradientDrawable g = new GradientDrawable();
            g.setCornerRadius(dp(12)); g.setColor(on ? 0xFFDCDEE0 : 0xFF2A2A2C);
            v.setBackground(g);
            v.setTextColor(on ? 0xFF111112 : Color.WHITE);
        }

        LinearLayout.LayoutParams larga() {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, dp(48));
            lp.topMargin = dp(8);
            return lp;
        }

        LinearLayout linha() { LinearLayout l = new LinearLayout(a); l.setGravity(Gravity.CENTER_VERTICAL); return l; }

        TextView texto(String t, int sp, int cor) {
            TextView v = new TextView(a);
            v.setText(t); v.setTextSize(sp); v.setTextColor(cor);
            return v;
        }

        int dp(float v) { return Math.round(v * dens); }
    }
}
