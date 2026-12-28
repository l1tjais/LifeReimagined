package com.lifereimagined.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.SystemClock;

/**
 * The stretch nudge: about every 20 minutes the phone looks at its own step
 * counter. When it has counted almost no steps for the time you picked, during
 * your day, it sends one quiet "stand up and stretch" notification.
 * Nothing leaves the phone and nothing is recorded except the last count.
 */
public final class StretchNudge {

    static final String PREFS = "stretch_nudge";
    static final String CHANNEL = "body_nudges";
    static final int NOTIFICATION_ID = 7302;
    static final int REQUEST_CODE = 7301;
    /** About this often the step count is checked. */
    static final long CHECK_EVERY_MS = 20L * 60L * 1000L;
    /** Fewer steps than this since the last time you moved still counts as sitting. */
    static final long MOVE_STEPS = 40;

    private StretchNudge() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean hasSensor(Context c) {
        SensorManager sm = (SensorManager) c.getSystemService(Context.SENSOR_SERVICE);
        return sm != null && sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null;
    }

    static boolean hasPermission(Context c) {
        if (Build.VERSION.SDK_INT < 29) return true;
        return c.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED;
    }

    /** Save the settings from the app and start or stop the checks. */
    static void configure(Context c, boolean enabled, int minutes, int fromMin, int toMin) {
        SharedPreferences.Editor e = prefs(c).edit()
            .putBoolean("enabled", enabled)
            .putInt("minutes", Math.max(20, Math.min(240, minutes)))
            .putInt("from", fromMin)
            .putInt("to", toMin);
        if (!enabled) e.putLong("lastSteps", -1).putLong("lastMoveAt", 0);
        e.apply();
        schedule(c);
    }

    private static PendingIntent alarmIntent(Context c, int flags) {
        Intent i = new Intent(c, StretchNudgeReceiver.class);
        return PendingIntent.getBroadcast(c, REQUEST_CODE, i, PendingIntent.FLAG_IMMUTABLE | flags);
    }

    /** Arm the next check, or cancel checks when the nudge is off. Safe to call often. */
    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("enabled", false) || !hasSensor(c) || !hasPermission(c)) {
            PendingIntent old = alarmIntent(c, PendingIntent.FLAG_NO_CREATE);
            if (old != null) { am.cancel(old); old.cancel(); }
            return;
        }
        // Inexact and allowed while idle: no exact-alarm permission, and it still runs when the phone sits still.
        am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,
            SystemClock.elapsedRealtime() + CHECK_EVERY_MS,
            alarmIntent(c, PendingIntent.FLAG_UPDATE_CURRENT));
    }

    /** What one check decides. */
    static final class Decision {
        final long lastSteps;
        final long lastMoveAt;
        final boolean nudge;
        Decision(long lastSteps, long lastMoveAt, boolean nudge) {
            this.lastSteps = lastSteps;
            this.lastMoveAt = lastMoveAt;
            this.nudge = nudge;
        }
    }

    /** Is this minute of the day inside your day (from..to, which may cross midnight)? */
    static boolean inWindow(int minute, int from, int to) {
        if (from == to) return true;
        return from < to ? (minute >= from && minute < to) : (minute >= from || minute < to);
    }

    /**
     * Pure: given the step counter now and what was saved last time, decide
     * whether you've been still long enough for a nudge. steps < 0 means no reading.
     */
    static Decision decide(long now, int minuteOfDay, long steps, long lastSteps, long lastMoveAt,
                           int minutes, int from, int to) {
        if (steps < 0) return new Decision(lastSteps, lastMoveAt, false);
        // First check, or the phone restarted (the counter starts again from 0).
        if (lastSteps < 0 || steps < lastSteps || lastMoveAt <= 0) return new Decision(steps, now, false);
        // You moved: start counting again.
        if (steps - lastSteps >= MOVE_STEPS) return new Decision(steps, now, false);
        // Outside your day the clock doesn't run, so the morning starts fresh.
        if (!inWindow(minuteOfDay, from, to)) return new Decision(steps, now, false);
        if (now - lastMoveAt >= minutes * 60_000L) return new Decision(steps, now, true);
        return new Decision(lastSteps, lastMoveAt, false);
    }

    static void notifySit(Context c, int minutes) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 33
            && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        if (nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Stretch nudges", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("A quiet nudge to stand up after sitting for a long time.");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(c, AppActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, NOTIFICATION_ID, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String time = minutes >= 90 ? "An hour and a half" : minutes >= 60 ? "About an hour" : minutes + " minutes";
        Notification n = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_pause)
            .setContentTitle("Time to stand up")
            .setContentText(time + " without moving. Stretch, or walk to a window. A minute is enough.")
            .setStyle(new Notification.BigTextStyle().bigText(time + " without moving. Stretch, or walk to a window. A minute is enough."))
            .setAutoCancel(true)
            .setTimeoutAfter(30L * 60L * 1000L)
            .setContentIntent(pi)
            .build();
        nm.notify(NOTIFICATION_ID, n);
    }
}
