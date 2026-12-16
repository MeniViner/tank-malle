package com.meniviner.tankmalle;

import android.content.Intent;
import android.content.res.Configuration;
import androidx.annotation.NonNull;
import androidx.car.app.*;
import androidx.car.app.validation.HostValidator;

public final class StationCarService extends CarAppService {
    // Queried by protocol 9+ only. Older hosts still receive the standard templates.
    @androidx.annotation.OptIn(markerClass = androidx.car.app.annotations.ExperimentalCarApi.class)
    @Override public int getCarAppThemeSource() { return THEME_SOURCE_APP; }

    @NonNull @Override public HostValidator createHostValidator() {
        return new HostValidator.Builder(this).addAllowedHosts(R.array.car_trusted_hosts).build();
    }
    @NonNull @Override public Session onCreateSession() { return new CarSession(); }

    static final class AlertGate {
        private long nextAlert;
        boolean claim(long now) {
            if (now < nextAlert) return false;
            nextAlert = now + 600_000;
            return true;
        }
    }

    static final class CarSession extends Session {
        private final AlertGate alerts = new AlertGate();
        private StationCarScreen root;
        @NonNull @Override public Screen onCreateScreen(@NonNull Intent intent) {
            root = new StationCarScreen(getCarContext(), StationCarScreen.Page.HOME,null,alerts);
            return root;
        }
        // The launcher and the window belong to the host. Reuse its existing stack
        // when it delivers a launch intent or resizes the projection.
        @Override public void onNewIntent(@NonNull Intent intent) {
            if (root != null && Intent.ACTION_MAIN.equals(intent.getAction())) refresh(null);
        }
        @Override public void onCarConfigurationChanged(@NonNull Configuration configuration) {
            if (root != null) refresh(configuration);
        }
        private void refresh(Configuration configuration) {
            ScreenManager screens = getCarContext().getCarService(ScreenManager.class);
            if (configuration != null) root.setWindow(configuration);
            if (screens.getStackSize() > 0 && screens.getTop() instanceof StationCarScreen active) active.hostResumed();
        }
    }
}
