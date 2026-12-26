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

    static final class CarSession extends Session {
        private StationCarScreen root;
        @NonNull @Override public Screen onCreateScreen(@NonNull Intent intent) {
            root = new StationCarScreen(getCarContext());
            CarQa.event(getCarContext(), "session_created");
            if (!CarSnapshot.fictional()) CarEntryReminders.onEntry(getCarContext());
            return root;
        }
        // A fresh launcher intent always returns to the same station session.
        // Window changes alone preserve the open task.
        @Override public void onNewIntent(@NonNull Intent intent) {
            if (root == null) return;
            CarProfile.onReconnect(getCarContext());
            var screens = getCarContext().getCarService(ScreenManager.class);
            if (screens.getStackSize()>1) screens.popToRoot();
            refresh();
        }
        @Override public void onCarConfigurationChanged(@NonNull Configuration configuration) {
            if (root != null) refresh();
        }
        private void refresh() {
            ScreenManager screens = getCarContext().getCarService(ScreenManager.class);
            if (screens.getStackSize() > 0 && screens.getTop() instanceof StationCarScreen active) active.hostResumed();
        }
    }
}
