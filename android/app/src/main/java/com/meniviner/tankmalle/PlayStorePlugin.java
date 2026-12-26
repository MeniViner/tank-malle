package com.meniviner.tankmalle;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.install.model.UpdateAvailability;
import java.util.concurrent.atomic.AtomicBoolean;

/** Ask Play about this installation's eligibility, never scrape the public version label. */
@CapacitorPlugin(name = "PlayStore")
public final class PlayStorePlugin extends Plugin {
    private static final String PACKAGE = "com.meniviner.tankmalle";
    static Intent listing(boolean preferStore) {
        Intent intent = new Intent(Intent.ACTION_VIEW,
            Uri.parse("https://play.google.com/store/apps/details?id=" + PACKAGE));
        if (preferStore) intent.setPackage("com.android.vending");
        return intent;
    }

    @PluginMethod public void openListing(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            for (boolean preferStore : new boolean[]{true, false}) {
                try {
                    getActivity().startActivity(listing(preferStore));
                    call.resolve();
                    return;
                } catch (ActivityNotFoundException | SecurityException unavailable) {
                    // A device without Play may still have a browser.
                }
            }
            call.reject("Google Play unavailable");
        });
    }

    static String status(int result) {
        return switch (result) {
            case UpdateAvailability.UPDATE_AVAILABLE -> "available";
            case UpdateAvailability.UPDATE_NOT_AVAILABLE -> "current";
            case UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS -> "inProgress";
            default -> "unknown";
        };
    }

    @PluginMethod public void checkUpdate(PluginCall call) {
        Handler handler = new Handler(Looper.getMainLooper());
        AtomicBoolean completed = new AtomicBoolean();
        Runnable timeout = () -> resolveOnce(call, completed, "unknown");
        if (!PACKAGE.equals(getContext().getPackageName())) {
            timeout.run();
            return;
        }
        handler.postDelayed(timeout, 12000);
        try {
            AppUpdateManagerFactory.create(getContext()).getAppUpdateInfo().addOnCompleteListener(task -> {
                handler.removeCallbacks(timeout);
                resolveOnce(call, completed, task.isSuccessful() && task.getResult() != null
                    ? status(task.getResult().updateAvailability()) : "unknown");
            });
        } catch (RuntimeException unavailable) {
            handler.removeCallbacks(timeout);
            timeout.run();
        }
    }

    private static void resolveOnce(PluginCall call, AtomicBoolean completed, String status) {
        if (!completed.compareAndSet(false, true)) return;
        JSObject result = new JSObject();
        result.put("status", status);
        call.resolve(result);
    }
}
