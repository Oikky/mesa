package com.mesa.widget;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.os.Bundle;

/** Só pra instalar pelo PC: am start -n com.mesa.widget/.Pin --es w player|volume|strip */
public class Pin extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        String w = getIntent().getStringExtra("w");
        Class<?> k = "volume".equals(w) ? Volume.class : "strip".equals(w) ? Strip.class : Player.class;
        getSystemService(AppWidgetManager.class).requestPinAppWidget(new ComponentName(this, k), null, null);
        finish();
    }
}
