package com.mesa.widget;

import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.bluetooth.BluetoothProfile;
import android.content.Context;
import android.os.SystemClock;
import android.util.Log;
import java.util.UUID;

/**
 * Bateria de cada lado dos fones QCY: serviço BLE a001, característica 0008 = [esquerdo, direito, estojo],
 * com o bit 7 = carregando. Lê em segundo plano a cada 60 s; quem não tem o serviço fica sem os lados.
 * Abrir a conexão BLE faz o tablet descartar áudio do fone (medido em 28/12/2026): abre uma vez, sem som tocando, e deixa aberta.
 */
class Fone {
    private static String dono;
    private static int[] lados;  // {esquerdo, direito}: -1 = esse lado não está conectado
    private static long ultima = -60000;
    private static BluetoothDevice ble;  // o endereço BLE achado: procurar de novo só se a leitura falhar

    private static BluetoothGatt gatt;  // a conexão aberta (ou abrindo)
    private static BluetoothGattCharacteristic bateria;  // null até a conexão ficar pronta

    private static UUID u(String curto) { return UUID.fromString("0000" + curto + "-0000-1000-8000-00805f9b34fb"); }

    /** O último valor lido deste fone (null se ainda não leu ou ele não informa); dispara a próxima leitura. */
    static synchronized int[] lados(Context c, BluetoothDevice d) {
        if (!d.getAddress().equals(dono)) { dono = d.getAddress(); lados = null; ble = null; fecha(); }
        if (SystemClock.elapsedRealtime() - ultima < 60000) return lados;
        Context app = c.getApplicationContext();
        if (bateria != null) {
            ultima = SystemClock.elapsedRealtime();
            if (!gatt.readCharacteristic(bateria)) fecha();
        } else if (gatt == null && !c.getSystemService(AudioManager.class).isMusicActive()) {
            ultima = SystemClock.elapsedRealtime();
            if (ble != null) abrir(app, ble); else procurar(app, d);
        }
        return lados;
    }

    /** O fone saiu do tablet: solta a conexão, senão o notebook e o celular não conseguem ler a bateria dele. */
    static synchronized void fecha() {
        if (gatt != null) { gatt.disconnect(); gatt.close(); }
        gatt = null; bateria = null; ultima = -60000;
    }

    private static synchronized void caiu(BluetoothGatt g, int status) {
        g.close();
        if (g != gatt) return;
        if (status != BluetoothGatt.GATT_SUCCESS && bateria == null) ble = null;  // nem abriu: o endereço pode ter mudado
        gatt = null; bateria = null;
    }

    private static synchronized void pronta(BluetoothGatt g) {
        if (g != gatt) return;
        BluetoothGattService s = g.getService(u("a001"));
        BluetoothGattCharacteristic ch = s == null ? null : s.getCharacteristic(u("0008"));
        if (ch == null || !g.readCharacteristic(ch)) { g.disconnect(); return; }
        bateria = ch;
        g.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_LOW_POWER);  // aberta mas quase sem usar o rádio
    }

    private static synchronized void guarda(byte[] v) {
        if (v == null || v.length < 2) return;
        int e = v[0] & 0x7f, dir = v[1] & 0x7f;
        // carregando = guardado no estojo: esse lado não está no ouvido
        lados = new int[] { e > 0 && e <= 100 && v[0] >= 0 ? e : -1, dir > 0 && dir <= 100 && v[1] >= 0 ? dir : -1 };
    }

    /** O endereço BLE do QCY não é o do áudio: procura o anúncio dele (empresa 0x521C) que cita o endereço do fone. */
    private static void procurar(Context c, BluetoothDevice fone) {
        BluetoothLeScanner sc = c.getSystemService(BluetoothManager.class).getAdapter().getBluetoothLeScanner();
        if (sc == null) return;
        String[] p = fone.getAddress().split(":");
        // no anúncio o endereço vem na ordem 2º 1º 3º 6º 5º 4º (visto no fone de verdade)
        String mac = (p[1] + p[0] + p[2] + p[5] + p[4] + p[3]).toLowerCase(java.util.Locale.ROOT);
        Handler h = new Handler(Looper.getMainLooper());
        ScanCallback cb = new ScanCallback() {
            private boolean achou;
            @Override public void onScanResult(int tipo, ScanResult r) {
                byte[] m = r.getScanRecord() == null ? null : r.getScanRecord().getManufacturerSpecificData(0x521C);
                if (achou || m == null) return;
                StringBuilder x = new StringBuilder();
                for (byte b : m) x.append(String.format("%02x", b & 0xff));
                if (x.indexOf(mac) < 0) return;
                achou = true;
                ble = r.getDevice();
                sc.stopScan(this);
                abrir(c, r.getDevice());
            }
            @Override public void onScanFailed(int erro) { Log.i("Mesa", "fone procura falhou " + erro); }
        };
        try {
            sc.startScan(java.util.Collections.singletonList(new ScanFilter.Builder().setManufacturerData(0x521C, new byte[0]).build()),
                         new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb);
            h.postDelayed(() -> { try { sc.stopScan(cb); } catch (Exception ignored) { /* Bluetooth desligou */ } }, 10000);
        } catch (SecurityException e) { Log.i("Mesa", "fone: sem permissão pra procurar"); }
    }

    private static synchronized void abrir(Context c, BluetoothDevice d) {
        if (gatt != null) return;
        try {
            gatt = d.connectGatt(c, false, new BluetoothGattCallback() {
                @Override public void onConnectionStateChange(BluetoothGatt g, int status, int estado) {
                    if (estado == BluetoothProfile.STATE_CONNECTED) g.discoverServices(); else caiu(g, status);
                }
                @Override public void onServicesDiscovered(BluetoothGatt g, int status) { pronta(g); }
                @SuppressWarnings("deprecation")
                @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic ch, int status) {
                    if (status == BluetoothGatt.GATT_SUCCESS) guarda(ch.getValue());
                }
            }, BluetoothDevice.TRANSPORT_LE);
            if (gatt == null) Log.i("Mesa", "fone ble: sem gatt");
        } catch (SecurityException e) { Log.i("Mesa", "fone ble: sem permissão"); }
    }
}
