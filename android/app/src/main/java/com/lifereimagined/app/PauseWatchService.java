package com.lifereimagined.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import java.util.Set;

/**
 * Watches which app comes to the front (using Android's usage access) and,
 * when it is one of the apps you picked, brings up the pause. It never sees
 * what is on screen, only the app's name and when it opened.
 */
public class PauseWatchService extends Service {

    private static final String CHANNEL = "lr_pause_guard";
    private static final int NOTIFICATION_ID = 7301;
    private static final long TICK_AWAKE_MS = 700L;
    private static final long TICK_ASLEEP_MS = 5000L;

    static volatile boolean running = false;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private long lastQuery = 0L;
    private String foreground = null;
    private String lastShownPkg = null;
    private long lastShownAt = 0L;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            long next = TICK_AWAKE_MS;
            try {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null && !pm.isInteractive()) {
                    next = TICK_ASLEEP_MS;
                } else {
                    check();
                }
            } catch (Exception ignored) {
                // keep going; one bad tick should never stop the pause
            }
            handler.postDelayed(this, next);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        startInForeground();
        lastQuery = System.currentTimeMillis() - 5000L;
        handler.post(tick);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // Android asks for this after every start request, even when already running.
        startInForeground();
        if (!PauseGuard.isEnabled(this) || !PauseGuard.hasUsageAccess(this) || !PauseGuard.canShowOnTop(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(tick);
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void startInForeground() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "The pause", NotificationManager.IMPORTANCE_MIN);
            ch.setDescription("Keeps the pause ready. It stays quiet and never makes a sound.");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_pause)
            .setContentTitle("The pause is on")
            .setContentText("It asks what you need before the apps you picked.")
            .setOngoing(true)
            .setShowWhen(false)
            .setContentIntent(pi)
            .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, n);
        }
    }

    private void check() {
        UsageStatsManager usm = (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
        if (usm == null) return;
        long now = System.currentTimeMillis();
        UsageEvents events = usm.queryEvents(lastQuery, now);
        lastQuery = now;
        String newest = null;
        UsageEvents.Event e = new UsageEvents.Event();
        while (events != null && events.hasNextEvent()) {
            events.getNextEvent(e);
            // ACTIVITY_RESUMED (Android 10+) has the same value as the older MOVE_TO_FOREGROUND.
            if (e.getEventType() == 1) newest = e.getPackageName();
        }
        boolean changed = false;
        if (newest != null && !newest.equals(foreground)) {
            foreground = newest;
            changed = true;
        }
        if (foreground == null || foreground.equals(getPackageName())) return;

        Set<String> watched = PauseGuard.packages(this);
        if (!watched.contains(foreground)) return;

        String pkg = foreground;
        long timer = PauseGuard.timerEnds(this, pkg);
        if (timer > 0 && now >= timer) {
            PauseGuard.clearTimer(this, pkg);
            show(pkg, "timeup");
            return;
        }
        if (changed && now >= PauseGuard.quietUntil(this, pkg)) {
            show(pkg, "open");
        }
    }

    private void show(String pkg, String mode) {
        long now = System.currentTimeMillis();
        if (pkg.equals(lastShownPkg) && now - lastShownAt < 2500L) return;
        lastShownPkg = pkg;
        lastShownAt = now;
        Intent i = new Intent(this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        i.putExtra(PauseGuard.EXTRA_PKG, pkg);
        i.putExtra(PauseGuard.EXTRA_LABEL, PauseGuard.labelOf(this, pkg));
        i.putExtra(PauseGuard.EXTRA_MODE, mode);
        try {
            // Allowed from the background because "Display over other apps" is on.
            startActivity(i);
        } catch (Exception ignored) {
            // If Android refuses, the app simply opens as normal.
        }
    }
}
