package com.lifereimagined.app;

import android.Manifest;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Lets the app turn the stretch nudge on and off and ask for the step counter permission. */
@CapacitorPlugin(
    name = "StretchNudge",
    permissions = { @Permission(alias = "activity", strings = { Manifest.permission.ACTIVITY_RECOGNITION }) }
)
public class StretchNudgePlugin extends Plugin {

    private JSObject status() {
        JSObject ret = new JSObject();
        ret.put("sensor", StretchNudge.hasSensor(getContext()));
        ret.put("permission", StretchNudge.hasPermission(getContext()));
        ret.put("enabled", StretchNudge.prefs(getContext()).getBoolean("enabled", false));
        return ret;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 29 || getPermissionState("activity") == PermissionState.GRANTED) {
            StretchNudge.schedule(getContext());
            call.resolve(status());
            return;
        }
        requestPermissionForAlias("activity", call, "permissionDone");
    }

    @PermissionCallback
    private void permissionDone(PluginCall call) {
        StretchNudge.schedule(getContext());
        call.resolve(status());
    }

    @PluginMethod
    public void configure(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        int minutes = call.getInt("minutes", 60);
        int from = call.getInt("from", 9 * 60);
        int to = call.getInt("to", 21 * 60);
        StretchNudge.configure(getContext(), enabled, minutes, from, to);
        call.resolve(status());
    }
}
