package com.lifereimagined.app;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.BatteryManager;
import android.os.Build;
import android.provider.Settings;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Small things for the calm screens:
 * - whether the phone is charging (and a note when that changes), for the bedside clock;
 * - keeping the screen on while the focus screen or the bedside clock shows;
 * - the app icon that follows the season or your chapter;
 * - the bed and wake times the screen saver clock uses, and a way to open its settings.
 */
@CapacitorPlugin(name = "Calm")
public class CalmPlugin extends Plugin {

    static final String PREFS = "lr_calm";
    /** Every app icon there is. "default" is the alias called MainActivity, so home screen icons keep working. */
    static final String[] ICONS = { "default", "winter", "spring", "summer", "autumn", "pine", "coral", "dusk", "sand", "teal" };

    private BroadcastReceiver powerReceiver;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @Override
    public void load() {
        powerReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                JSObject ret = new JSObject();
                ret.put("charging", Intent.ACTION_POWER_CONNECTED.equals(intent.getAction()));
                notifyListeners("chargingChange", ret);
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_POWER_CONNECTED);
        f.addAction(Intent.ACTION_POWER_DISCONNECTED);
        if (Build.VERSION.SDK_INT >= 33) {
            getContext().registerReceiver(powerReceiver, f, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(powerReceiver, f);
        }
    }

    @Override
    protected void handleOnDestroy() {
        try {
            if (powerReceiver != null) getContext().unregisterReceiver(powerReceiver);
        } catch (Exception ignored) {
            // already gone
        }
        powerReceiver = null;
        super.handleOnDestroy();
    }

    /** The icon is changed while the app is out of sight, so nothing closes in front of you. */
    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        applyIcon(getContext());
    }

    // ---------- Charging ----------

    static boolean isCharging(Context c) {
        Intent battery = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (battery == null) return false;
        int plugged = battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
        return plugged != 0;
    }

    @PluginMethod
    public void isCharging(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("charging", isCharging(getContext()));
        call.resolve(ret);
    }

    // ---------- Keep the screen on ----------

    @PluginMethod
    public void keepAwake(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        final Activity a = getActivity();
        if (a == null) {
            call.resolve();
            return;
        }
        a.runOnUiThread(() -> {
            if (on) a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    // ---------- App icon ----------

    private static boolean knownIcon(String name) {
        if (name == null) return false;
        for (String i : ICONS) if (i.equals(name)) return true;
        return false;
    }

    private static ComponentName component(Context c, String icon) {
        String cls = "default".equals(icon)
            ? "com.lifereimagined.app.MainActivity"
            : "com.lifereimagined.app.Icon" + Character.toUpperCase(icon.charAt(0)) + icon.substring(1);
        return new ComponentName(c.getPackageName(), cls);
    }

    private static boolean enabled(PackageManager pm, ComponentName cn, boolean onByDefault) {
        int s = pm.getComponentEnabledSetting(cn);
        if (s == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) return onByDefault;
        return s == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    /** The icon the home screen shows right now. */
    static String currentIcon(Context c) {
        PackageManager pm = c.getPackageManager();
        for (String i : ICONS) {
            if (enabled(pm, component(c, i), "default".equals(i))) return i;
        }
        return "default";
    }

    /** Switch to the wanted icon: the new one is turned on before the old one goes, so there is always one. */
    static void applyIcon(Context c) {
        String want = prefs(c).getString("icon", null);
        if (!knownIcon(want)) return;
        String now = currentIcon(c);
        if (want.equals(now)) return;
        PackageManager pm = c.getPackageManager();
        try {
            pm.setComponentEnabledSetting(component(c, want),
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
            for (String i : ICONS) {
                if (i.equals(want)) continue;
                ComponentName cn = component(c, i);
                if (enabled(pm, cn, "default".equals(i))) {
                    pm.setComponentEnabledSetting(cn, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
                }
            }
        } catch (Exception ignored) {
            // A phone that refuses keeps the icon it has.
        }
    }

    @PluginMethod
    public void setAppIcon(PluginCall call) {
        String icon = call.getString("icon");
        if (!knownIcon(icon)) {
            call.reject("Unknown icon");
            return;
        }
        prefs(getContext()).edit().putString("icon", icon).apply();
        JSObject ret = new JSObject();
        ret.put("current", currentIcon(getContext()));
        ret.put("wanted", icon);
        call.resolve(ret);
    }

    @PluginMethod
    public void getAppIcon(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("current", currentIcon(getContext()));
        call.resolve(ret);
    }

    // ---------- The screen saver clock ----------

    /** Bed and wake times (HH:mm) and an optional line, for the clock Android shows while charging. */
    @PluginMethod
    public void setClockInfo(PluginCall call) {
        SharedPreferences.Editor e = prefs(getContext()).edit();
        String bed = call.getString("bed");
        String wake = call.getString("wake");
        String line = call.getString("line");
        if (bed != null) e.putString("bed", bed);
        if (wake != null) e.putString("wake", wake);
        if (line != null) e.putString("line", line);
        e.apply();
        call.resolve();
    }

    @PluginMethod
    public void openScreenSaverSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_DREAM_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception ex) {
            try {
                Intent i = new Intent(Settings.ACTION_DISPLAY_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception ignored) {
                call.reject("No screen saver settings on this phone");
                return;
            }
        }
        call.resolve();
    }
}
