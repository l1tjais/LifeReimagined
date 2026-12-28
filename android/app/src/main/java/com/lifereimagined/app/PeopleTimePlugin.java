package com.lifereimagined.app;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CallLog;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.provider.Telephony;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.HashSet;
import java.util.Set;

/**
 * People time: counts calls and texts with the people you added in the app.
 *
 * Only runs once you switch it on. The app sends the last digits of the numbers
 * you linked to your people; this reads the phone's call history and text list,
 * and hands back only rows whose number matches one of those. For each match it
 * returns the number's key, the time, and for calls how long they lasted. Message
 * text is never read (the body column is never asked for), and no other number
 * ever leaves this file.
 *
 * Picking a contact uses Android's own picker, which shares just the one contact
 * picked, so the app never needs to read your whole contact list.
 */
@CapacitorPlugin(
    name = "PeopleTime",
    permissions = {
        @Permission(alias = "calls", strings = { Manifest.permission.READ_CALL_LOG }),
        @Permission(alias = "texts", strings = { Manifest.permission.READ_SMS })
    }
)
public class PeopleTimePlugin extends Plugin {

    private static final int MAX_ROWS = 5000;

    private JSObject statusObject() {
        JSObject ret = new JSObject();
        ret.put("calls", getPermissionState("calls") == PermissionState.GRANTED);
        ret.put("texts", getPermissionState("texts") == PermissionState.GRANTED);
        return ret;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject());
    }

    @PluginMethod
    public void ask(PluginCall call) {
        boolean calls = Boolean.TRUE.equals(call.getBoolean("calls", true));
        boolean texts = Boolean.TRUE.equals(call.getBoolean("texts", true));
        if (calls && texts) requestPermissionForAliases(new String[] { "calls", "texts" }, call, "askDone");
        else if (calls) requestPermissionForAlias("calls", call, "askDone");
        else if (texts) requestPermissionForAlias("texts", call, "askDone");
        else call.resolve(statusObject());
    }

    @PermissionCallback
    private void askDone(PluginCall call) {
        call.resolve(statusObject());
    }

    /** Android's page for this app, where "Allow restricted settings" and permissions live. */
    @PluginMethod
    public void openAppInfo(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            i.setData(Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open app info");
        }
    }

    @PluginMethod
    public void pickContact(PluginCall call) {
        try {
            Intent i = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
            startActivityForResult(call, i, "contactPicked");
        } catch (Exception e) {
            call.reject("No contact picker on this phone");
        }
    }

    @ActivityCallback
    private void contactPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            ret.put("picked", false);
            call.resolve(ret);
            return;
        }
        Uri uri = result.getData().getData();
        String[] cols = {
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        };
        try (Cursor c = getContext().getContentResolver().query(uri, cols, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                ret.put("picked", true);
                ret.put("name", c.getString(0));
                ret.put("number", c.getString(1));
            } else {
                ret.put("picked", false);
            }
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not read the picked contact");
        }
    }

    /** Same rule as the app: the last 9 digits, so +44 7700… and 07700… match. */
    static String key(String number) {
        if (number == null) return "";
        StringBuilder d = new StringBuilder();
        for (int i = 0; i < number.length(); i++) {
            char ch = number.charAt(i);
            if (ch >= '0' && ch <= '9') d.append(ch);
        }
        String s = d.toString();
        return s.length() > 9 ? s.substring(s.length() - 9) : s;
    }

    @PluginMethod
    public void read(PluginCall call) {
        JSArray keysArr = call.getArray("keys");
        final long since = call.getLong("since", 0L);
        final long until = call.getLong("until", System.currentTimeMillis());
        final Set<String> keys = new HashSet<>();
        try {
            if (keysArr != null) {
                for (int i = 0; i < keysArr.length(); i++) {
                    String k = keysArr.getString(i);
                    // Very short numbers (like a voicemail code) would match too much.
                    if (k != null && k.length() >= 6) keys.add(k);
                }
            }
        } catch (Exception e) {
            call.reject("Bad numbers");
            return;
        }
        final boolean calls = getPermissionState("calls") == PermissionState.GRANTED;
        final boolean texts = getPermissionState("texts") == PermissionState.GRANTED;
        new Thread(() -> {
            JSArray rows = new JSArray();
            ContentResolver cr = getContext().getContentResolver();
            String[] range = { String.valueOf(since), String.valueOf(until) };
            if (!keys.isEmpty() && calls) {
                String[] cols = { CallLog.Calls.NUMBER, CallLog.Calls.DATE, CallLog.Calls.DURATION, CallLog.Calls.TYPE };
                try (Cursor c = cr.query(CallLog.Calls.CONTENT_URI, cols,
                        CallLog.Calls.DATE + " > ? AND " + CallLog.Calls.DATE + " <= ?", range,
                        CallLog.Calls.DATE + " DESC")) {
                    int n = 0;
                    while (c != null && c.moveToNext() && n < MAX_ROWS) {
                        n++;
                        int type = c.getInt(3);
                        long sec = c.getLong(2);
                        // Only calls that were picked up count: no missed or declined ones.
                        if (sec <= 0 || (type != CallLog.Calls.INCOMING_TYPE && type != CallLog.Calls.OUTGOING_TYPE)) continue;
                        String k = key(c.getString(0));
                        if (!keys.contains(k)) continue;
                        JSObject r = new JSObject();
                        r.put("key", k);
                        r.put("at", c.getLong(1));
                        r.put("kind", "call");
                        r.put("sec", sec);
                        rows.put(r);
                    }
                } catch (Exception ignored) {
                    // No call history on this device (a tablet, say): nothing to count.
                }
            }
            if (!keys.isEmpty() && texts) {
                // Address, date and type only. The message body is never asked for.
                String[] cols = { Telephony.Sms.ADDRESS, Telephony.Sms.DATE, Telephony.Sms.TYPE };
                try (Cursor c = cr.query(Telephony.Sms.CONTENT_URI, cols,
                        Telephony.Sms.DATE + " > ? AND " + Telephony.Sms.DATE + " <= ?", range,
                        Telephony.Sms.DATE + " DESC")) {
                    int n = 0;
                    while (c != null && c.moveToNext() && n < MAX_ROWS) {
                        n++;
                        int type = c.getInt(2);
                        if (type != Telephony.Sms.MESSAGE_TYPE_INBOX && type != Telephony.Sms.MESSAGE_TYPE_SENT) continue;
                        String k = key(c.getString(0));
                        if (!keys.contains(k)) continue;
                        JSObject r = new JSObject();
                        r.put("key", k);
                        r.put("at", c.getLong(1));
                        r.put("kind", "text");
                        rows.put(r);
                    }
                } catch (Exception ignored) {
                    // No text messages on this device: nothing to count.
                }
            }
            JSObject ret = new JSObject();
            ret.put("rows", rows);
            ret.put("calls", calls);
            ret.put("texts", texts);
            call.resolve(ret);
        }).start();
    }
}
