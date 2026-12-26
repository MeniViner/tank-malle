package com.meniviner.tankmalle;

import androidx.car.app.CarContext;
import android.content.Context;
import android.util.Log;

/** Only fixed event labels, no payload, exception text, device IDs or coordinates. */
final class CarQa {
    static void event(Context context, String label) {
        if (!BuildConfig.DEBUG || !label.matches("[a-zA-Z_.-]{1,48}")) return;
        int api = 0;
        try { if (context instanceof CarContext car) api = car.getCarAppApiLevel(); }
        catch (RuntimeException ignored) {}
        Log.d("TankCarQA", BuildConfig.FLAVOR + " " + BuildConfig.VERSION_NAME + "/" +
            BuildConfig.VERSION_CODE + " api=" + api + " " + label);
    }
}
