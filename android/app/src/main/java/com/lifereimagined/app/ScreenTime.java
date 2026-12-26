package com.lifereimagined.app;

import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Adds up how long apps were on screen each day, the way Android's own
 * Digital Wellbeing counts it: time an app is in front, leaving out the home
 * screen. Uses the same usage access the pause already asks for.
 */
final class ScreenTime {

    // Event types, by number so older Android versions compile and run the same.
    private static final int RESUMED = 1;          // ACTIVITY_RESUMED / MOVE_TO_FOREGROUND
    private static final int PAUSED = 2;           // ACTIVITY_PAUSED / MOVE_TO_BACKGROUND
    private static final int SCREEN_OFF = 16;      // SCREEN_NON_INTERACTIVE (Android 9+)
    private static final int KEYGUARD_SHOWN = 17;  // lock screen came up (Android 9+)
    private static final int STOPPED = 23;         // ACTIVITY_STOPPED (Android 10+)
    private static final int SHUTDOWN = 26;        // DEVICE_SHUTDOWN (Android 10+)

    private ScreenTime() {}

    /** One entry per day, oldest first: local date (YYYY-MM-DD) and minutes on screen. */
    static final class Day {
        final String date;
        final long minutes;
        Day(String date, long minutes) { this.date = date; this.minutes = minutes; }
    }

    static Day[] lastDays(Context c, int days) {
        if (days < 1) days = 1;
        if (days > 10) days = 10;
        long now = System.currentTimeMillis();

        // Midnight at the start of each day, plus the coming midnight as the end.
        long[] starts = new long[days + 1];
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(now);
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        cal.add(Calendar.DAY_OF_MONTH, -(days - 1));
        for (int i = 0; i <= days; i++) {
            starts[i] = cal.getTimeInMillis();
            cal.add(Calendar.DAY_OF_MONTH, 1);
        }
        long[] totals = new long[days];

        UsageStatsManager usm = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
        if (usm != null) {
            Set<String> skip = homeScreens(c);
            // Look back a little so an app already open at midnight is counted.
            UsageEvents events = usm.queryEvents(starts[0] - 3L * 60 * 60 * 1000, now);
            UsageEvents.Event e = new UsageEvents.Event();
            Counter counter = new Counter(totals, starts, skip);
            while (events != null && events.hasNextEvent()) {
                events.getNextEvent(e);
                counter.feed(e.getEventType(), e.getTimeStamp(), e.getPackageName());
            }
            // Still on screen right now.
            counter.finish(now);
        }

        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        Day[] out = new Day[days];
        for (int i = 0; i < days; i++) {
            out[i] = new Day(fmt.format(starts[i]), Math.round(totals[i] / 60000.0));
        }
        return out;
    }

    /** Walks usage events in order and adds up the time some app was in front. */
    static final class Counter {
        private final long[] totals;
        private final long[] starts;
        private final Set<String> skip;
        private String current = null;
        private long since = 0;

        Counter(long[] totals, long[] starts, Set<String> skip) {
            this.totals = totals;
            this.starts = starts;
            this.skip = skip;
        }

        void feed(int type, long t, String pkg) {
            if (type == RESUMED) {
                if (current != null && current.equals(pkg)) return; // another screen of the same app
                if (current != null) add(totals, starts, since, t);
                current = skip.contains(pkg) ? null : pkg;
                since = t;
            } else if ((type == PAUSED || type == STOPPED) && current != null && current.equals(pkg)) {
                add(totals, starts, since, t);
                current = null;
            } else if (type == SCREEN_OFF || type == KEYGUARD_SHOWN || type == SHUTDOWN) {
                if (current != null) add(totals, starts, since, t);
                current = null;
            }
        }

        void finish(long now) {
            if (current != null) add(totals, starts, since, now);
            current = null;
        }
    }

    /** Splits one stretch of screen time across the days it touches. */
    private static void add(long[] totals, long[] starts, long from, long to) {
        if (to <= from) return;
        for (int i = 0; i < totals.length; i++) {
            long a = Math.max(from, starts[i]);
            long b = Math.min(to, starts[i + 1]);
            if (b > a) totals[i] += b - a;
        }
    }

    /** The home screen apps, which Android's own count leaves out too. */
    private static Set<String> homeScreens(Context c) {
        Set<String> out = new HashSet<>();
        try {
            Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
            List<ResolveInfo> found = c.getPackageManager().queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY);
            for (ResolveInfo ri : found) out.add(ri.activityInfo.packageName);
        } catch (Exception ignored) {}
        return out;
    }
}
