package com.lifereimagined.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import androidx.core.app.NotificationManagerCompat;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Payments from bank notifications: the saved switch, the apps that were picked,
 * and the few notifications waiting for the app to read them.
 *
 * Only notifications from picked apps that mention an amount of money are kept,
 * at most 60 of them and never longer than a week. The app takes them the next
 * time it opens, keeps the amount and the shop name, and this list is emptied.
 */
final class PaymentNotices {

    static final String PREFS = "payment_notices";
    static final String KEY_ENABLED = "enabled";
    static final String KEY_PACKAGES = "packages";
    static final String KEY_QUEUE = "queue";

    private static final int MAX_WAITING = 60;
    private static final long MAX_AGE_MS = 7L * 24 * 60 * 60 * 1000;

    // A currency sign or code next to a number. Anything else is never kept.
    private static final Pattern MONEY = Pattern.compile(
        "([€£$₹¥]|\\b(EUR|USD|GBP|CHF|PLN|SEK|NOK|DKK|CZK|HUF|RON|AUD|CAD|INR|Rs)\\b|zł|\\bkr\\b)\\s?-?\\s?\\d|\\d\\s?([€£$₹¥]|\\b(EUR|USD|GBP|CHF|PLN|SEK|NOK|DKK|CZK|HUF|RON|AUD|CAD|INR)\\b|zł|\\bkr\\b)",
        Pattern.CASE_INSENSITIVE);

    private PaymentNotices() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean isEnabled(Context c) {
        return prefs(c).getBoolean(KEY_ENABLED, false);
    }

    static Set<String> packages(Context c) {
        return new HashSet<>(prefs(c).getStringSet(KEY_PACKAGES, new HashSet<>()));
    }

    static boolean hasAccess(Context c) {
        return NotificationManagerCompat.getEnabledListenerPackages(c).contains(c.getPackageName());
    }

    static ComponentName component(Context c) {
        return new ComponentName(c, PaymentNoticeService.class);
    }

    static boolean looksLikeMoney(String s) {
        return s != null && MONEY.matcher(s).find();
    }

    /** Saves the switch and the picked apps. Switching off empties the waiting list too. */
    static void configure(Context c, boolean enabled, Set<String> pkgs) {
        SharedPreferences.Editor e = prefs(c).edit()
            .putBoolean(KEY_ENABLED, enabled)
            .putStringSet(KEY_PACKAGES, pkgs);
        if (!enabled) e.remove(KEY_QUEUE);
        e.apply();
    }

    static synchronized void add(Context c, JSONObject notice) {
        try {
            JSONArray old = queue(c);
            JSONArray next = new JSONArray();
            long now = System.currentTimeMillis();
            for (int i = 0; i < old.length(); i++) {
                JSONObject o = old.optJSONObject(i);
                if (o != null && now - o.optLong("at", 0) < MAX_AGE_MS) next.put(o);
            }
            next.put(notice);
            while (next.length() > MAX_WAITING) next.remove(0);
            prefs(c).edit().putString(KEY_QUEUE, next.toString()).apply();
        } catch (Exception ignored) {}
    }

    static int waiting(Context c) {
        return queue(c).length();
    }

    /** Hands over everything waiting and forgets it. */
    static synchronized JSONArray take(Context c) {
        JSONArray q = queue(c);
        prefs(c).edit().remove(KEY_QUEUE).apply();
        return q;
    }

    private static JSONArray queue(Context c) {
        try {
            return new JSONArray(prefs(c).getString(KEY_QUEUE, "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }
}
