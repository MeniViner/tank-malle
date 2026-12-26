package com.meniviner.tankmalle;

import android.os.Looper;
import androidx.car.app.HandshakeInfo;
import androidx.car.app.OnDoneCallback;
import androidx.car.app.Screen;
import androidx.car.app.model.*;
import androidx.car.app.serialization.Bundleable;
import androidx.car.app.testing.TestCarContext;
import androidx.car.app.testing.TestScreenManager;
import androidx.lifecycle.Lifecycle;
import com.meniviner.tankmalle.CarDemoText.Page;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, qualifiers = "en")
public class CarDemoScreenTest {
    TestCarContext context;
    TestScreenManager screens;
    Screen root;
    @Before public void setup() {
        context = TestCarContext.createCarContext(RuntimeEnvironment.getApplication());
        screens = context.getCarService(TestScreenManager.class);
        api(6);
        root = new Screen(context) {
            @Override public Template onGetTemplate() { return new MessageTemplate.Builder("Stations").build(); }
        };
        context.getLifecycleOwner().getRegistry().setCurrentState(Lifecycle.State.RESUMED);
        screens.push(root);
    }
    void api(int level) { context.updateHandshakeInfo(new HandshakeInfo("demo.host", level)); }
    List<Row> entries() {
        List<Row> rows = new ArrayList<>();
        CarProfile.addDemoEntry(context, rows);
        return rows;
    }
    static void idle() { Shadows.shadowOf(Looper.getMainLooper()).idle(); }
    static void click(OnClickDelegate delegate) {
        delegate.sendClick(new OnDoneCallback() {});
        idle();
    }
    static void parked(OnClickDelegate delegate) {
        assertTrue(delegate.isParkedOnly());
        click(delegate);
    }
    Template top() throws Exception {
        return (Template)Bundleable.create(screens.getTop().onGetTemplate()).get();
    }

    @Test public void apiOneDoesNotExposeDemoAndReconnectRejectsEntryFromOldSession() {
        api(1);
        assertTrue(entries().isEmpty());
        api(2);
        OnClickDelegate old = entries().get(0).getOnClickDelegate();
        CarProfile.onReconnect(context);
        parked(old);
        assertSame(root, screens.getTop());
    }

    @Test public void legacyListAndTabsUseOnlyStaticLinksToParkedBodies() throws Exception {
        for (int level : new int[]{2, 5, 6, 7, 8, 9}) {
            api(level);
            parked(entries().get(0).getOnClickDelegate());
            Template menu = top();
            assertEquals(2, screens.getStackSize());
            if (level < 6) {
                for (Item row : ((ListTemplate)menu).getSingleList().getItems())
                    assertTrue(((Row)row).getOnClickDelegate().isParkedOnly());
            } else {
                TabTemplate tabs = (TabTemplate)menu;
                assertEquals(4, tabs.getTabs().size());
                assertEquals(level >= 9, tabs.getStyle() != null);
                Template content = tabs.getTabContents().getTemplate();
                if (level >= 8) {
                    var sections = ((SectionedItemTemplate)content).getSections();
                    assertEquals(level >= 9, sections.get(0) instanceof CondensedSection);
                    List<Item> items = new ArrayList<>();
                    sections.get(0).getItemsDelegate().requestItemRange(0, 0, new OnDoneCallback() {
                        @Override public void onSuccess(Bundleable result) {
                            try { items.add((Item)((List<?>)result.get()).get(0)); }
                            catch (Exception error) { throw new AssertionError(error); }
                        }
                    });
                    idle();
                    Item first = items.get(0);
                    assertTrue((first instanceof Row row ? row.getOnClickDelegate() :
                            ((CondensedItem)first).getOnClickDelegate()).isParkedOnly());
                } else assertTrue(content instanceof ListTemplate);
                tabs.getTabCallbackDelegate().sendTabSelected("JOURNAL", new OnDoneCallback() {});
                idle();
                assertEquals("JOURNAL", ((TabTemplate)top()).getActiveTabContentId());
                tabs.getTabCallbackDelegate().sendTabSelected("STATIONS", new OnDoneCallback() {});
                idle();
                assertSame(root, screens.getTop());
            }
            screens.popToRoot();
        }
    }

    LongMessageTemplate vehicle() throws Exception {
        parked(entries().get(0).getOnClickDelegate());
        var content = (ListTemplate)((TabTemplate)top()).getTabContents().getTemplate();
        parked(((Row)content.getSingleList().getItems().get(0)).getOnClickDelegate());
        return (LongMessageTemplate)top();
    }

    @Test public void dataOnlyInProtectedBodyAndNoAdditionalStackForReportChanges() throws Exception {
        LongMessageTemplate car = vehicle();
        assertEquals("My Vehicle", car.getTitle().toString());
        assertTrue(car.getMessage().toString().contains("Sunny"));
        assertTrue(car.getMessage().toString().contains("1,000 km"));
        assertTrue(car.getMessage().toString().contains("18.5 km"));
        assertTrue(car.getMessage().toString().contains("12.5 km/L"));
        parked(car.getActions().get(0).getOnClickDelegate());
        LongMessageTemplate journal = (LongMessageTemplate)top();
        String text = journal.getMessage().toString();
        assertTrue(text.contains("Measured trips"));
        assertTrue(text.contains("Vehicle log"));
        assertTrue(text.contains("Fuel"));
        assertTrue(text.contains("Service"));
        parked(journal.getActions().get(0).getOnClickDelegate());
        LongMessageTemplate cost = (LongMessageTemplate)top();
        String rates = cost.getMessage().toString();
        assertTrue(rates.contains("1,200\u202f₪"));
        assertTrue(rates.contains("1.20\u202f₪/km"));
        assertTrue(rates.contains("0.55\u202f₪/km"));
        assertTrue(rates.contains("0.35\u202f₪/km"));
        assertTrue(rates.contains("−0.05\u202f₪/km"));
        assertTrue(rates.contains("Estimated ownership cost/km"));
        for (int i = 0; i < 3; i++) parked(((LongMessageTemplate)top()).getActions().get(1).getOnClickDelegate());
        String missing = ((LongMessageTemplate)top()).getMessage().toString();
        assertTrue(missing.contains("Missing insurance data"));
        assertFalse(missing.contains("₪/km"));
        assertEquals(3, screens.getStackSize());
        for (Action shortcut : cost.getActionStrip().getActions()) assertFalse(shortcut.getOnClickDelegate().isParkedOnly());
        click(cost.getActionStrip().getActions().get(0).getOnClickDelegate());
        assertSame(root, screens.getTop());
    }

    @Test public void reconnectAndBackPreventDisclosureOrStaleCallbacks() throws Exception {
        LongMessageTemplate old = vehicle();
        Screen protectedScreen = screens.getTop();
        CarProfile.onReconnect(context);
        assertSame(root, screens.getTop());
        assertTrue(protectedScreen.onGetTemplate() instanceof MessageTemplate);
        parked(old.getActions().get(0).getOnClickDelegate());
        assertSame(root, screens.getTop());
        vehicle();
        context.getOnBackPressedDispatcher().onBackPressed();
        idle();
        assertSame(root, screens.getTop());
    }

    @Test public void lostCapabilityCannotRenderExistingReport() throws Exception {
        vehicle();
        api(1);
        assertTrue(top() instanceof MessageTemplate);
        api(6);
        assertTrue(top() instanceof MessageTemplate);
    }

    @Test public void hebrewJournalRespectsRecordLimitAndNeverDisplaysFreeText() throws Exception {
        JSONObject fixture = CarDemoText.load(context);
        JSONObject first = fixture.getJSONArray("periods").getJSONObject(0);
        first.getJSONArray("log").getJSONObject(0).put("note", "PRIVATE");
        CarDemoText he = new CarDemoText(true);
        String body = he.report(fixture, Page.JOURNAL, 0, 2);
        assertTrue(body.contains("שמש"));
        assertTrue(body.contains("תדלוק"));
        assertTrue(body.contains("\u206611,000 ק״מ\u2069"));
        assertFalse(body.contains("טיפול"));
        assertFalse(body.contains("PRIVATE"));
        String missing = he.report(fixture, Page.VEHICLE, 3, 4);
        assertTrue(missing.contains("אין נתונים"));
        assertFalse(missing.contains("0 ק״מ"));
    }
}
