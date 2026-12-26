package com.meniviner.tankmalle;

import android.graphics.SurfaceTexture;
import android.os.Looper;
import android.view.Surface;
import androidx.car.app.SurfaceContainer;
import java.time.Duration;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.maplibre.android.tile.TileOperation;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.LooperMode;
import static org.junit.Assert.*;

/** Tests the display lifecycle without tile downloads or loading the MapLibre JNI renderer. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
@LooperMode(LooperMode.Mode.PAUSED)
public class FuelMapSurfaceTest {
    private int failures, frames;
    private FuelMapSurface surface;

    @Before public void create() {
        surface = new FuelMapSurface(RuntimeEnvironment.getApplication(), ignored -> fail(),
                () -> failures++, () -> frames++);
    }
    @After public void close() { surface.close(); }

    private void advance(long millis) {
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(millis));
    }

    @Test public void noSurfaceCallbackFallsBackOnce() {
        advance(FuelMapSurface.SURFACE_MS - 1);
        assertEquals(0,failures);
        advance(1);
        assertEquals(1,failures);
        advance(20_000);
        assertEquals(1,failures);
        assertEquals(0,frames);
    }

    @Test public void replacementGetsItsOwnDeadlineAndRejectsLateWork() {
        var old = surface.begin(false);
        advance(FuelMapSurface.FRAME_MS - 100);
        old.post(() -> fail("stale callback escaped teardown"));
        var replacement = surface.begin(false);
        old.post(() -> fail("retired listener posted new work"));
        old.styleLoaded();
        old.tile(TileOperation.EndParse);
        old.frame();
        for (int i=0;i<3;i++) old.tile(TileOperation.Error);
        advance(101);
        assertEquals(0,failures);
        assertEquals(0,frames);
        replacement.styleLoaded();
        replacement.frame(); // no successfully parsed tile
        advance(FuelMapSurface.FRAME_MS - 101);
        assertEquals(1,failures);
        assertEquals(0,frames);
        replacement.tile(TileOperation.EndParse);
        replacement.frame();
        assertEquals(0,frames);
    }

    @Test public void eachDisplayReportsItsOwnFirstCompleteFrameExactlyOnce() {
        for (int i=1;i<=2;i++) {
            var token = surface.begin(false);
            token.tile(TileOperation.EndParse);
            token.frame();
            assertEquals(i-1,frames);
            token.styleLoaded();
            token.frame();
            token.frame();
            advance(12_000);
            assertEquals(i,frames);
            assertEquals(0,failures);
        }
        surface.begin(true); // host destroyed the last display and never replaced it
        advance(FuelMapSurface.SURFACE_MS);
        assertEquals(1,failures);
    }

    @Test public void isolatedErrorsRecoverButThreeConsecutiveErrorsFallBack() {
        var token = surface.begin(false);
        token.tile(TileOperation.Error);
        token.tile(TileOperation.Error);
        token.tile(TileOperation.EndParse);
        token.tile(TileOperation.Error);
        token.tile(TileOperation.Error);
        assertEquals(0,failures);
        token.tile(TileOperation.Error);
        token.tile(TileOperation.Error);
        advance(15_000);
        assertEquals(1,failures);
    }

    @Test public void explicitExitCancelsTimersAndPendingCallbacks() {
        var token = surface.begin(false);
        token.post(() -> fail("closed screen received a callback"));
        surface.close();
        surface.close();
        token.styleLoaded();
        token.tile(TileOperation.EndParse);
        token.frame();
        advance(20_000);
        assertEquals(0,failures);
        assertEquals(0,frames);
    }

    @Test public void invalidAndLateSurfacesAreReleasedWithoutReopeningDisplay() {
        var texture = new SurfaceTexture(0);
        try {
            var invalid = new Surface(texture);
            surface.onSurfaceAvailable(new SurfaceContainer(invalid,0,480,160));
            assertFalse(invalid.isValid());
            assertEquals(1,failures);
            var late = new Surface(texture);
            surface.onSurfaceAvailable(new SurfaceContainer(late,800,480,160));
            assertFalse(late.isValid());
            advance(15_000);
            assertEquals(1,failures);
        } finally { texture.release(); }
    }
}
