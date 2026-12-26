package com.meniviner.tankmalle;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        registerPlugin(CarDashboardPlugin.class);
        registerPlugin(PlayStorePlugin.class);
        registerPlugin(TankTripsPlugin.class);
        registerPlugin(TankRemotePushPlugin.class);
        NotificationCategories.createChannels(this);
        super.onCreate(state);
    }
}
