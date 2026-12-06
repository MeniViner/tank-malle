package com.meniviner.tankmalle;

import org.junit.Test;
import static org.junit.Assert.*;

public class CarEntryRemindersTest {
    @Test public void requiresConsentPermissionAndAnItemAndDeduplicatesReconnects() {
        String today = "2026-11-12", yesterday = "2026-11-11";
        assertTrue(CarEntryReminders.shouldNotify(true, true, today, yesterday, true));
        assertFalse(CarEntryReminders.shouldNotify(true, true, today, today, true));
        assertFalse(CarEntryReminders.shouldNotify(false, true, today, yesterday, true));
        assertFalse(CarEntryReminders.shouldNotify(true, false, today, yesterday, true));
        assertFalse(CarEntryReminders.shouldNotify(true, true, today, yesterday, false));
    }
    @Test public void refusesExpiredAndFutureSnapshots() {
        long now = 2 * CarEntryReminders.WEEK;
        assertTrue(CarEntryReminders.fresh(now-1, now));
        assertFalse(CarEntryReminders.fresh(now-CarEntryReminders.WEEK, now));
        assertFalse(CarEntryReminders.fresh(now+1, now));
        assertFalse(CarEntryReminders.fresh(0, now));
    }
}
