package com.lifereimagined.app;

import android.app.AppOpsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Process;
import android.provider.Settings;
import java.util.HashSet;
import java.util.Set;

/**
 * Shared settings and checks for "the pause": which apps it covers, when it
 * should stay quiet for an app, and whether Android has given the two
 * permissions it needs. Everything stays in this phone's private storage.
 */
final class PauseGuard {
    static final String PREFS = "lr_pause_guard";
    static final String KEY_ENABLED = "enabled";
    static final String KEY_PACKAGES = "packages";
    static final String EXTRA_PKG = "lr_pause_pkg";
    static final String EXTRA_LABEL = "lr_pause_label";
    static final String EXTRA_MODE = "lr_pause_mode";

    private PauseGuard() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean isEnabled(Context c) {
        return prefs(c).getBoolean(KEY_ENABLED, false);
    }

    static Set<String> packages(Context c) {
        return new HashSet<>(prefs(c).getStringSet(KEY_PACKAGES, new HashSet<>()));
    }

    /** Until when (epoch ms) the pause stays quiet for this app. */
    static long quietUntil(Context c, String pkg) {
        return prefs(c).getLong("quiet_" + pkg, 0L);
    }

    /** When a chosen play time for this app ends (epoch ms), or 0. */
    static long timerEnds(Context c, String pkg) {
        return prefs(c).getLong("timer_" + pkg, 0L);
    }

    static void allow(Context c, String pkg, long minutes, boolean timer) {
        long until = System.currentTimeMillis() + Math.max(1, minutes) * 60_000L;
        SharedPreferences.Editor e = prefs(c).edit().putLong("quiet_" + pkg, until);
        if (timer) e.putLong("timer_" + pkg, until); else e.remove("timer_" + pkg);
        e.apply();
    }

    static void clearTimer(Context c, String pkg) {
        prefs(c).edit().remove("timer_" + pkg).putLong("quiet_" + pkg, 0L).apply();
    }

    static boolean hasUsageAccess(Context c) {
        try {
            AppOpsManager ops = (AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
            int mode;
            if (Build.VERSION.SDK_INT >= 29) {
                mode = ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName());
            } else {
                mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName());
            }
            if (mode == AppOpsManager.MODE_DEFAULT) {
                return c.checkCallingOrSelfPermission(android.Manifest.permission.PACKAGE_USAGE_STATS) == PackageManager.PERMISSION_GRANTED;
            }
            return mode == AppOpsManager.MODE_ALLOWED;
        } catch (Exception e) {
            return false;
        }
    }

    static boolean canShowOnTop(Context c) {
        return Settings.canDrawOverlays(c);
    }

    static String labelOf(Context c, String pkg) {
        try {
            PackageManager pm = c.getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
            return String.valueOf(pm.getApplicationLabel(info));
        } catch (Exception e) {
            return pkg;
        }
    }

    /** Starts or stops the watcher so it matches the saved settings and permissions. */
    static void sync(Context c) {
        boolean shouldRun = isEnabled(c) && !packages(c).isEmpty() && hasUsageAccess(c) && canShowOnTop(c);
        Intent svc = new Intent(c, PauseWatchService.class);
        if (shouldRun) {
            try {
                c.startForegroundService(svc);
            } catch (Exception ignored) {
                // Android may refuse a start from the background; the next app open retries.
            }
        } else {
            c.stopService(svc);
        }
    }
}
