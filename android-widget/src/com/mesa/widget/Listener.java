package com.mesa.widget;

import android.content.ComponentName;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.media.MediaMetadata;
import android.os.Handler;
import android.os.Looper;
import android.service.notification.NotificationListenerService;
import java.util.ArrayList;
import java.util.List;

/** Acesso a notificações só pra ver o que toca no tablet: quando muda, redesenha o widget na hora. */
public class Listener extends NotificationListenerService {
    final Handler h = new Handler(Looper.getMainLooper());
    final List<MediaController> watched = new ArrayList<>();
    final Runnable refresh = () -> Mesa.refresh(this);
    final MediaController.Callback cb = new MediaController.Callback() {
        @Override public void onPlaybackStateChanged(PlaybackState s) { later(); }
        @Override public void onMetadataChanged(MediaMetadata m) { later(); }
    };
    final MediaSessionManager.OnActiveSessionsChangedListener sessions = this::watch;

    void later() { h.removeCallbacks(refresh); h.postDelayed(refresh, 400); }

    void watch(List<MediaController> l) {
        for (MediaController mc : watched) mc.unregisterCallback(cb);
        watched.clear();
        if (l != null) for (MediaController mc : l) { mc.registerCallback(cb, h); watched.add(mc); }
        later();
    }

    @Override public void onListenerConnected() {
        MediaSessionManager m = getSystemService(MediaSessionManager.class);
        ComponentName me = new ComponentName(this, Listener.class);
        m.addOnActiveSessionsChangedListener(sessions, me, h);
        watch(m.getActiveSessions(me));
    }

    @Override public void onListenerDisconnected() {
        getSystemService(MediaSessionManager.class).removeOnActiveSessionsChangedListener(sessions);
        watch(null);
    }
}
