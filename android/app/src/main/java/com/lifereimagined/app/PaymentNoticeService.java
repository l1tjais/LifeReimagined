package com.lifereimagined.app;

import android.app.Notification;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import org.json.JSONObject;

/**
 * Notices payments in bank notifications. Android hands every notification to a
 * listener like this one; it ignores all of them unless the switch in Money is on,
 * the notification comes from an app you picked, and it mentions an amount of money.
 * Nothing is read from any other app, and nothing is sent anywhere.
 */
public class PaymentNoticeService extends NotificationListenerService {

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            Context c = getApplicationContext();
            if (sbn == null || !PaymentNotices.isEnabled(c)) return;
            String pkg = sbn.getPackageName();
            if (pkg == null || !PaymentNotices.packages(c).contains(pkg)) return;
            Notification n = sbn.getNotification();
            if (n == null || sbn.isOngoing()) return;
            // Group summaries repeat what the single notifications already said.
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle x = n.extras;
            if (x == null) return;
            String title = str(x.getCharSequence(Notification.EXTRA_TITLE));
            CharSequence big = x.getCharSequence(Notification.EXTRA_BIG_TEXT);
            String text = str(big != null ? big : x.getCharSequence(Notification.EXTRA_TEXT));
            if (!PaymentNotices.looksLikeMoney(title + " " + text)) return;

            JSONObject o = new JSONObject();
            o.put("pkg", pkg);
            o.put("label", label(c, pkg));
            o.put("title", cut(title));
            o.put("text", cut(text));
            o.put("at", sbn.getPostTime());
            PaymentNotices.add(c, o);
        } catch (Exception ignored) {}
    }

    private static String str(CharSequence s) {
        return s == null ? "" : s.toString();
    }

    private static String cut(String s) {
        return s.length() > 400 ? s.substring(0, 400) : s;
    }

    private static String label(Context c, String pkg) {
        try {
            PackageManager pm = c.getPackageManager();
            return String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)));
        } catch (Exception e) {
            return pkg;
        }
    }
}
