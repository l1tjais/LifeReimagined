package com.lifereimagined.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.HandlerThread;
import java.util.Calendar;
import java.util.concurrent.atomic.AtomicBoolean;

/** One stretch-nudge check: read the step counter, decide, maybe nudge, arm the next check. */
public class StretchNudgeReceiver extends BroadcastReceiver {

    private static final long READ_TIMEOUT_MS = 5000;

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context app = context.getApplicationContext();
        SharedPreferences p = StretchNudge.prefs(app);
        if (!p.getBoolean("enabled", false) || !StretchNudge.hasPermission(app)) {
            StretchNudge.schedule(app);
            return;
        }
        SensorManager sm = (SensorManager) app.getSystemService(Context.SENSOR_SERVICE);
        Sensor counter = sm != null ? sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) : null;
        if (counter == null) {
            StretchNudge.schedule(app);
            return;
        }
        final PendingResult pending = goAsync();
        final HandlerThread thread = new HandlerThread("stretch-nudge");
        thread.start();
        final Handler handler = new Handler(thread.getLooper());
        final AtomicBoolean done = new AtomicBoolean(false);
        final SensorEventListener[] holder = new SensorEventListener[1];

        holder[0] = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent event) {
                if (event.values == null || event.values.length == 0) return;
                complete(app, sm, holder[0], (long) event.values[0], done, pending, thread);
            }

            @Override
            public void onAccuracyChanged(Sensor sensor, int accuracy) {}
        };
        sm.registerListener(holder[0], counter, SensorManager.SENSOR_DELAY_NORMAL, handler);
        handler.postDelayed(() -> complete(app, sm, holder[0], -1, done, pending, thread), READ_TIMEOUT_MS);
    }

    private static void complete(Context app, SensorManager sm, SensorEventListener l, long steps,
                                 AtomicBoolean done, PendingResult pending, HandlerThread thread) {
        if (!done.compareAndSet(false, true)) return;
        try {
            sm.unregisterListener(l);
            SharedPreferences p = StretchNudge.prefs(app);
            Calendar cal = Calendar.getInstance();
            int minute = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
            int minutes = p.getInt("minutes", 60);
            StretchNudge.Decision d = StretchNudge.decide(
                System.currentTimeMillis(), minute, steps,
                p.getLong("lastSteps", -1), p.getLong("lastMoveAt", 0),
                minutes, p.getInt("from", 9 * 60), p.getInt("to", 21 * 60));
            p.edit().putLong("lastSteps", d.lastSteps).putLong("lastMoveAt", d.lastMoveAt).apply();
            if (d.nudge) StretchNudge.notifySit(app, minutes);
        } catch (Exception ignored) {
            // A missed check is fine; the next one comes in 20 minutes.
        } finally {
            StretchNudge.schedule(app);
            pending.finish();
            thread.quitSafely();
        }
    }
}
