package com.lifereimagined.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.os.Handler;
import android.os.Looper;
import android.service.dreams.DreamService;
import android.text.format.DateFormat;
import android.view.View;
import java.util.Calendar;
import java.util.Date;
import java.util.Random;

/**
 * The calm clock Android can show while the phone charges (Settings > Display > Screen saver).
 * Black, with the time, the date and one quiet line. Between bedtime and wake-up it turns
 * a dim warm amber and keeps the screen as dark as it can. It shifts a little every minute
 * so nothing burns into the screen.
 */
public class CalmClockDream extends DreamService {

    private final Handler handler = new Handler(Looper.getMainLooper());
    private ClockView view;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (view == null) return;
            view.refresh();
            long now = System.currentTimeMillis();
            handler.postDelayed(this, 60_000 - (now % 60_000) + 50);
        }
    };

    @Override
    public void onAttachedToWindow() {
        super.onAttachedToWindow();
        setInteractive(false); // a touch wakes the phone, like any screen saver
        setFullscreen(true);
        view = new ClockView(this);
        setContentView(view);
    }

    @Override
    public void onDreamingStarted() {
        super.onDreamingStarted();
        view.refresh();
        setScreenBright(!view.isNight());
        handler.post(tick);
    }

    @Override
    public void onDreamingStopped() {
        handler.removeCallbacks(tick);
        super.onDreamingStopped();
    }

    @Override
    public void onDetachedFromWindow() {
        handler.removeCallbacks(tick);
        view = null;
        super.onDetachedFromWindow();
    }

    static int minutesOf(String hhmm, int fallback) {
        try {
            String[] p = hhmm.split(":");
            int h = Integer.parseInt(p[0]);
            int m = Integer.parseInt(p[1]);
            if (h < 0 || h > 23 || m < 0 || m > 59) return fallback;
            return h * 60 + m;
        } catch (Exception e) {
            return fallback;
        }
    }

    /** Between bedtime and wake-up, read from the app's settings (23:00 to 07:00 until it has told us). */
    static boolean isNight(Context c, Calendar cal) {
        SharedPreferences p = CalmPlugin.prefs(c);
        int bed = minutesOf(p.getString("bed", "23:00"), 23 * 60);
        int wake = minutesOf(p.getString("wake", "07:00"), 7 * 60);
        int now = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
        if (bed > wake) return now >= bed || now < wake;
        return now >= bed && now < wake;
    }

    private final class ClockView extends View {
        private final Paint timePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint smallPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Random random = new Random();
        private String time = "";
        private String date = "";
        private String line = "";
        private boolean night = false;
        private float dx = 0f;
        private float dy = 0f;

        ClockView(Context c) {
            super(c);
            setBackgroundColor(Color.BLACK);
            timePaint.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
            timePaint.setTextAlign(Paint.Align.CENTER);
            smallPaint.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
            smallPaint.setTextAlign(Paint.Align.CENTER);
        }

        boolean isNight() {
            return night;
        }

        void refresh() {
            Context c = getContext();
            Calendar cal = Calendar.getInstance();
            Date d = cal.getTime();
            boolean wasNight = night;
            night = CalmClockDream.isNight(c, cal);
            time = DateFormat.format(DateFormat.is24HourFormat(c) ? "HH:mm" : "h:mm", d).toString();
            date = DateFormat.format("EEEE d MMMM", d).toString();
            String saved = CalmPlugin.prefs(c).getString("line", "");
            line = night ? (saved == null || saved.isEmpty() ? "Nothing needs you until morning." : saved) : "";
            // A small step somewhere new each minute keeps the screen from wearing in.
            dx = (random.nextFloat() - 0.5f) * 0.12f;
            dy = (random.nextFloat() - 0.5f) * 0.16f;
            if (wasNight != night) setScreenBright(!night);
            invalidate();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            int w = getWidth();
            int h = getHeight();
            if (w == 0 || h == 0) return;
            float cx = w / 2f + dx * w;
            float cy = h / 2f + dy * h;
            int main = night ? Color.argb(170, 196, 134, 92) : Color.argb(210, 236, 238, 242);
            int soft = night ? Color.argb(110, 196, 134, 92) : Color.argb(140, 236, 238, 242);
            float size = Math.min(w, h) * 0.26f;
            timePaint.setColor(main);
            timePaint.setTextSize(size);
            canvas.drawText(time, cx, cy, timePaint);
            smallPaint.setColor(soft);
            smallPaint.setTextSize(size * 0.16f);
            canvas.drawText(date, cx, cy + size * 0.42f, smallPaint);
            if (!line.isEmpty()) {
                smallPaint.setTextSize(size * 0.14f);
                canvas.drawText(line, cx, cy + size * 0.78f, smallPaint);
            }
        }
    }
}
