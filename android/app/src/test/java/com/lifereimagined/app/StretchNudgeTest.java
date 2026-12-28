package com.lifereimagined.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class StretchNudgeTest {
    private static final long MIN = 60_000L;
    private static final int FROM = 9 * 60, TO = 21 * 60;

    @Test
    public void firstCheckOnlyRemembers() {
        StretchNudge.Decision d = StretchNudge.decide(1000, 600, 500, -1, 0, 60, FROM, TO);
        assertFalse(d.nudge);
        assertEquals(500, d.lastSteps);
        assertEquals(1000, d.lastMoveAt);
    }

    @Test
    public void nudgesAfterAnHourStill() {
        long start = 10_000_000L;
        StretchNudge.Decision d = StretchNudge.decide(start + 40 * MIN, 640, 510, 500, start, 60, FROM, TO);
        assertFalse(d.nudge);
        assertEquals(500, d.lastSteps);
        d = StretchNudge.decide(start + 61 * MIN, 661, 520, d.lastSteps, d.lastMoveAt, 60, FROM, TO);
        assertTrue(d.nudge);
        // The clock starts again after a nudge.
        d = StretchNudge.decide(start + 81 * MIN, 681, 525, d.lastSteps, d.lastMoveAt, 60, FROM, TO);
        assertFalse(d.nudge);
    }

    @Test
    public void walkingResets() {
        long start = 10_000_000L;
        StretchNudge.Decision d = StretchNudge.decide(start + 70 * MIN, 670, 600, 500, start, 60, FROM, TO);
        assertFalse(d.nudge);
        assertEquals(start + 70 * MIN, d.lastMoveAt);
    }

    @Test
    public void quietOutsideYourDayAndAfterRestart() {
        long start = 10_000_000L;
        assertFalse(StretchNudge.decide(start + 120 * MIN, 22 * 60, 500, 500, start, 60, FROM, TO).nudge);
        assertFalse(StretchNudge.decide(start + 120 * MIN, 600, 20, 500, start, 60, FROM, TO).nudge);
        assertFalse(StretchNudge.decide(start + 120 * MIN, 600, -1, 500, start, 60, FROM, TO).nudge);
    }

    @Test
    public void windowCanCrossMidnight() {
        assertTrue(StretchNudge.inWindow(23 * 60, 20 * 60, 2 * 60));
        assertTrue(StretchNudge.inWindow(60, 20 * 60, 2 * 60));
        assertFalse(StretchNudge.inWindow(12 * 60, 20 * 60, 2 * 60));
    }
}
