package com.meniviner.tankmalle;

import android.content.Intent;
import com.google.android.play.core.install.model.UpdateAvailability;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class PlayStorePluginTest {
    @Test public void listingPrefersPlayAndFallsBackToSameHttpsPage() {
        Intent store = PlayStorePlugin.listing(true), browser = PlayStorePlugin.listing(false);
        assertEquals("com.android.vending", store.getPackage());
        assertNull(browser.getPackage());
        assertEquals(Intent.ACTION_VIEW, store.getAction());
        assertEquals("https://play.google.com/store/apps/details?id=com.meniviner.tankmalle",store.getDataString());
        assertEquals(store.getData(), browser.getData());
    }
    @Test public void neverInfersCurrentFromAnUnknownResult() {
        assertEquals("current",PlayStorePlugin.status(UpdateAvailability.UPDATE_NOT_AVAILABLE));
        assertEquals("available",PlayStorePlugin.status(UpdateAvailability.UPDATE_AVAILABLE));
        assertEquals("inProgress",PlayStorePlugin.status(UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS));
        assertEquals("unknown",PlayStorePlugin.status(UpdateAvailability.UNKNOWN));
        assertEquals("unknown",PlayStorePlugin.status(-1));
    }
}
