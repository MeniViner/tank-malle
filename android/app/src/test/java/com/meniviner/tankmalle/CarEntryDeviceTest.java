package com.meniviner.tankmalle;

import android.Manifest;
import android.app.*;
import android.content.Intent;
import android.net.Uri;
import java.util.Calendar;
import java.util.TimeZone;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class CarEntryDeviceTest {
    private Application app;
    private NotificationManager manager;
    private String scope="owner/car";
    @Before public void setup() {
        app=RuntimeEnvironment.getApplication();
        manager=app.getSystemService(NotificationManager.class);
        Shadows.shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS);
        CarDashboardPlugin.state(app).edit().putString("scope",scope).putString("owner","owner").putLong("carBinding",1).putLong("carGeneration",1).commit();
    }
    private JSONObject row(String id,String car) throws Exception {
        return new JSONObject().put("category","maintenance").put("title","טיפול "+id).put("body","הגיע מועד הטיפול")
                .put("occurrence",id).put("url","/open?vehicle="+car+"&to="+Uri.encode("/vehicle/reminders/"+id));
    }
    private void snapshot(long asOf, JSONObject... rows) throws Exception {
        JSONArray items=new JSONArray();
        for(JSONObject r: rows) items.put(r);
        JSONObject data=new JSONObject().put("scope",scope).put("schemaVersion",2).put("binding",1).put("generation",1).put("asOf",asOf).put("remindersByDay",new JSONObject()
                .put(CarEntryReminders.day(System.currentTimeMillis()),items));
        CarDashboardPlugin.state(app).edit().putString("phoneCalendar",data.toString()).commit();
    }
    @Test public void postsWithConsentAndMatchingVehicleThenRetractsTheSnoozedOccurrence() throws Exception {
        long now=System.currentTimeMillis();
        var oil=row("oil","car"); var tires=row("tires","car");
        snapshot(now,row("other","different"),oil,tires);
        CarEntryReminders.onEntry(app);
        assertEquals(0,manager.getActiveNotifications().length);
        CarEntryReminders.setEnabled(app,scope,true);
        CarEntryReminders.onEntry(app);
        assertEquals(1,manager.getActiveNotifications().length);
        Notification n=manager.getActiveNotifications()[0].getNotification();
        assertEquals("טיפול oil",n.extras.getString(Notification.EXTRA_TITLE));
        Intent intent=Shadows.shadowOf(n.contentIntent).getSavedIntent();
        assertEquals("owner",intent.getStringExtra(TankPushService.EXTRA_OWNER));
        assertEquals(oil.getString("url"),intent.getStringExtra(TankPushService.EXTRA_ROUTE));
        CarEntryReminders.onEntry(app);
        assertEquals(1,manager.getActiveNotifications().length);
        snapshot(now,tires);
        CarEntryReminders.reconcile(app);
        assertEquals(0,manager.getActiveNotifications().length);
        CarEntryReminders.onEntry(app);
        assertEquals(0,manager.getActiveNotifications().length);
    }
    @Test public void deniedPermissionExpiredSnapshotAndMutedChannelDoNotConsumeDailyAllowance() throws Exception {
        long now=System.currentTimeMillis();
        CarEntryReminders.setEnabled(app,scope,true);
        snapshot(now-CarEntryReminders.WEEK,row("oil","car"));
        CarEntryReminders.onEntry(app);
        assertEquals(0,manager.getActiveNotifications().length);
        snapshot(now,row("oil","car"));
        Shadows.shadowOf(app).denyPermissions(Manifest.permission.POST_NOTIFICATIONS);
        CarEntryReminders.onEntry(app);
        assertEquals(0,manager.getActiveNotifications().length);
        Shadows.shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS);
        manager.createNotificationChannel(new NotificationChannel("tank-malle-inspections","טסט שנתי",NotificationManager.IMPORTANCE_HIGH));
        manager.createNotificationChannel(new NotificationChannel("tank-malle-reminders","טיפולי רכב",NotificationManager.IMPORTANCE_NONE));
        CarEntryReminders.onEntry(app);
        assertEquals(0,manager.getActiveNotifications().length);
        String doc="/vehicle?doc=test&vehicle=car";
        JSONObject test=row("test","car").put("category","inspection").put("url","/open?vehicle=car&to="+Uri.encode(doc));
        snapshot(now,test);
        CarEntryReminders.onEntry(app);
        assertEquals(1,manager.getActiveNotifications().length);
        CarEntryReminders.setEnabled(app,scope,false);
        assertEquals(0,manager.getActiveNotifications().length);
    }
    @Test public void aCachedNotificationDisappearsWhenItsTextChangesOrTheAccountChanges() throws Exception {
        long now=System.currentTimeMillis();
        var item=row("oil","car");
        snapshot(now,item);
        CarEntryReminders.setEnabled(app,scope,true);
        CarEntryReminders.onEntry(app);
        assertEquals(1,manager.getActiveNotifications().length);
        snapshot(now,item.put("body","הטיפול מתקרב"));
        CarEntryReminders.reconcile(app);
        assertEquals(0,manager.getActiveNotifications().length);
        CarEntryReminders.changeVehicle(app,true);
        assertFalse(CarEntryReminders.enabled(app,scope));
        CarEntryReminders.setEnabled(app,scope,true);
        CarEntryReminders.onEntry(app);
        assertEquals(1,manager.getActiveNotifications().length);
        CarDashboardPlugin.state(app).edit().putString("scope","other/car").commit();
        CarEntryReminders.reconcile(app);
        assertEquals(0,manager.getActiveNotifications().length);
    }
    @Test public void timeoutEndsAtLocalMidnightOnClockChangeDays() {
        TimeZone old=TimeZone.getDefault();
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("Asia/Jerusalem"));
            Calendar clock=Calendar.getInstance();
            for(int[] date:new int[][]{{2026,Calendar.MARCH,27},{2026,Calendar.OCTOBER,25}}) {
                clock.clear(); clock.set(date[0],date[1],date[2],23,58,0);
                assertEquals(120000,CarEntryReminders.lifetime(clock.getTimeInMillis()));
                clock.set(Calendar.HOUR_OF_DAY,1);
                assertEquals(6*3600000L,CarEntryReminders.lifetime(clock.getTimeInMillis()));
            }
        } finally { TimeZone.setDefault(old); }
    }
}
