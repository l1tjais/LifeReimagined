package com.lifereimagined.app;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;

/** The bridge for payments from bank notifications: status, Android's access screen, the picked apps, and handing over what's waiting. */
@CapacitorPlugin(name = "PaymentNotices")
public class PaymentNoticesPlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        JSObject ret = new JSObject();
        ret.put("access", PaymentNotices.hasAccess(c));
        ret.put("enabled", PaymentNotices.isEnabled(c));
        ret.put("waiting", PaymentNotices.waiting(c));
        call.resolve(ret);
    }

    @PluginMethod
    public void openAccess(PluginCall call) {
        Context c = getContext();
        Intent i;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            i.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, PaymentNotices.component(c).flattenToString());
        } else {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            c.startActivity(i);
            call.resolve();
        } catch (Exception first) {
            try {
                Intent plain = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
                plain.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(plain);
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not open Android settings", e);
            }
        }
    }

    @PluginMethod
    public void configure(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Set<String> pkgs = new HashSet<>();
        try {
            JSONArray json = call.getArray("packages", new JSArray());
            for (int i = 0; i < json.length(); i++) pkgs.add(json.getString(i));
        } catch (Exception ignored) {}
        PaymentNotices.configure(getContext(), enabled, pkgs);
        call.resolve();
    }

    @PluginMethod
    public void take(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ret.put("notices", new JSArray(PaymentNotices.take(getContext()).toString()));
        } catch (Exception e) {
            ret.put("notices", new JSArray());
        }
        call.resolve(ret);
    }
}
