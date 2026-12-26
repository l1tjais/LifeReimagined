package com.lifereimagined.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Base64;
import android.app.NotificationManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;

/**
 * The bridge between the app and "the pause": checks the two Android
 * permissions, lists apps to pick from, saves the choice, and tells the app
 * when a picked app was opened so it can ask what you need.
 */
@CapacitorPlugin(name = "PauseGuard")
public class PauseGuardPlugin extends Plugin {

    private static JSObject pending = null;

    @Override
    public void load() {
        Activity a = getActivity();
        if (a != null) takeFromIntent(a.getIntent(), false);
        // Bring the watcher back in step after an update or a permission change.
        PauseGuard.sync(getContext());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        takeFromIntent(intent, true);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        PauseGuard.sync(getContext());
    }

    private void takeFromIntent(Intent intent, boolean notify) {
        if (intent == null || !intent.hasExtra(PauseGuard.EXTRA_PKG)) return;
        JSObject data = new JSObject();
        data.put("pkg", intent.getStringExtra(PauseGuard.EXTRA_PKG));
        data.put("label", intent.getStringExtra(PauseGuard.EXTRA_LABEL));
        data.put("mode", intent.getStringExtra(PauseGuard.EXTRA_MODE));
        data.put("at", System.currentTimeMillis());
        intent.removeExtra(PauseGuard.EXTRA_PKG);
        // Hand it straight to the app if it is listening, otherwise keep it until asked.
        if (notify && hasListeners("pause")) {
            pending = null;
            notifyListeners("pause", data);
        } else {
            pending = data;
        }
    }

    @PluginMethod
    public void takePending(PluginCall call) {
        JSObject ret = new JSObject();
        if (pending != null) {
            ret.put("pause", pending);
            pending = null;
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        JSObject ret = new JSObject();
        ret.put("usageAccess", PauseGuard.hasUsageAccess(c));
        ret.put("showOnTop", PauseGuard.canShowOnTop(c));
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        ret.put("notifications", nm != null && nm.areNotificationsEnabled());
        boolean battery = true;
        try {
            PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
            if (pm != null) battery = pm.isIgnoringBatteryOptimizations(c.getPackageName());
        } catch (Exception ignored) {}
        ret.put("batteryUnrestricted", battery);
        ret.put("running", PauseWatchService.running);
        ret.put("enabled", PauseGuard.isEnabled(c));
        call.resolve(ret);
    }

    @PluginMethod
    public void openUsageAccess(PluginCall call) {
        openSettings(call, Settings.ACTION_USAGE_ACCESS_SETTINGS, true);
    }

    @PluginMethod
    public void openShowOnTop(PluginCall call) {
        openSettings(call, Settings.ACTION_MANAGE_OVERLAY_PERMISSION, true);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        openSettings(call, Settings.ACTION_APPLICATION_DETAILS_SETTINGS, true);
    }

    private void openSettings(PluginCall call, String action, boolean withPackage) {
        Context c = getContext();
        Intent i = new Intent(action);
        if (withPackage) i.setData(Uri.parse("package:" + c.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            c.startActivity(i);
            call.resolve();
        } catch (Exception first) {
            try {
                Intent plain = new Intent(action);
                plain.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(plain);
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not open Android settings", e);
            }
        }
    }

    @PluginMethod
    public void listApps(PluginCall call) {
        final Context c = getContext();
        new Thread(() -> {
            try {
                PackageManager pm = c.getPackageManager();
                Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
                List<ResolveInfo> found = pm.queryIntentActivities(launcher, 0);
                Set<String> seen = new HashSet<>();
                JSArray apps = new JSArray();
                for (ResolveInfo ri : found) {
                    String pkg = ri.activityInfo.packageName;
                    if (pkg.equals(c.getPackageName()) || !seen.add(pkg)) continue;
                    ApplicationInfo ai = ri.activityInfo.applicationInfo;
                    boolean game = ai.category == ApplicationInfo.CATEGORY_GAME;
                    //noinspection deprecation
                    if ((ai.flags & ApplicationInfo.FLAG_IS_GAME) != 0) game = true;
                    JSObject app = new JSObject();
                    app.put("pkg", pkg);
                    app.put("label", String.valueOf(ri.loadLabel(pm)));
                    app.put("game", game);
                    app.put("icon", iconData(ri.loadIcon(pm)));
                    apps.put(app);
                }
                JSObject ret = new JSObject();
                ret.put("apps", apps);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Could not list apps", e);
            }
        }).start();
    }

    private static String iconData(Drawable d) {
        try {
            int size = 72;
            Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bmp);
            d.setBounds(0, 0, size, size);
            d.draw(canvas);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.PNG, 100, out);
            return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }

    @PluginMethod
    public void configure(PluginCall call) {
        Context c = getContext();
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Set<String> pkgs = new HashSet<>();
        try {
            JSArray arr = call.getArray("packages", new JSArray());
            JSONArray json = arr;
            for (int i = 0; i < json.length(); i++) pkgs.add(json.getString(i));
        } catch (Exception ignored) {}
        PauseGuard.prefs(c).edit()
            .putBoolean(PauseGuard.KEY_ENABLED, enabled)
            .putStringSet(PauseGuard.KEY_PACKAGES, pkgs)
            .apply();
        PauseGuard.sync(c);
        call.resolve();
    }

    @PluginMethod
    public void allow(PluginCall call) {
        String pkg = call.getString("pkg");
        if (pkg == null) { call.reject("pkg is required"); return; }
        Integer minutes = call.getInt("minutes", 30);
        boolean timer = Boolean.TRUE.equals(call.getBoolean("timer", false));
        PauseGuard.allow(getContext(), pkg, minutes == null ? 30 : minutes, timer);
        call.resolve();
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        String pkg = call.getString("pkg");
        Context c = getContext();
        Intent i = pkg != null ? c.getPackageManager().getLaunchIntentForPackage(pkg) : null;
        if (i == null) { call.reject("That app could not be opened"); return; }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            c.startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("That app could not be opened", e);
        }
    }

    /** Minutes on screen for each of the last few days, oldest first. Needs usage access. */
    @PluginMethod
    public void screenTime(PluginCall call) {
        final Context c = getContext();
        if (!PauseGuard.hasUsageAccess(c)) { call.reject("Usage access is off", "NO_ACCESS"); return; }
        Integer asked = call.getInt("days", 7);
        final int days = asked == null ? 7 : asked;
        new Thread(() -> {
            try {
                JSArray list = new JSArray();
                for (ScreenTime.Day d : ScreenTime.lastDays(c, days)) {
                    JSObject day = new JSObject();
                    day.put("date", d.date);
                    day.put("minutes", d.minutes);
                    list.put(day);
                }
                JSObject ret = new JSObject();
                ret.put("days", list);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Could not read screen time", e);
            }
        }).start();
    }
}
