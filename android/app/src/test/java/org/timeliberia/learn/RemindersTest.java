package org.timeliberia.learn;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import java.io.IOException;
import java.util.List;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlarmManager;

// Reminders before a class, on simulated phones.
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {26, 30, 33, 35, 36})
public class RemindersTest {
  private static final long MIN = 60_000;
  private static final long START = 1_900_000_000_000L;
  private Application app;

  @Before
  public void setUp() {
    app = RuntimeEnvironment.getApplication();
    Shadows.shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS);
    ShadowAlarmManager.setCanScheduleExactAlarms(true);
  }

  private static JSONObject times(boolean alarm) throws org.json.JSONException {
    return new JSONObject("{\"reminders\":[60,10],\"alarm\":" + alarm + ",\"sessions\":[{\"id\":\"s1\",\"title\":\"Week 1\",\"course\":\"QuickBooks\",\"kind\":\"ONLINE\",\"startsAt\":" + START + ",\"href\":\"/learn/k1\"}]}");
  }

  private List<Notification> shown() {
    return Shadows.shadowOf((NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE)).getAllNotifications();
  }

  private static String title(Notification n) {
    return String.valueOf(n.extras.getCharSequence(Notification.EXTRA_TITLE));
  }

  private Long next() {
    ShadowAlarmManager.ScheduledAlarm a = Shadows.shadowOf((AlarmManager) app.getSystemService(Context.ALARM_SERVICE)).peekNextScheduledAlarm();
    return a == null ? null : a.getTriggerAtMs();
  }

  @Test
  public void remindsAtEachTimeAlsoWithNoConnection() {
    Reminders.refresh(app, START - 120 * MIN, c -> times(false));
    assertEquals(0, shown().size());
    assertEquals(Long.valueOf(START - 60 * MIN), next());

    Reminders.refresh(app, START - 60 * MIN, c -> { throw new IOException("no connection"); });
    assertEquals(1, shown().size());
    assertEquals("Class in 1 hour", title(shown().get(0)));
    assertEquals("https://learn.timeliberia.org/learn/k1", Shadows.shadowOf(shown().get(0).contentIntent).getSavedIntent().getDataString());
    assertEquals(Long.valueOf(START - 10 * MIN), next());

    // The same reminder does not come twice; the next replaces it.
    Calls.manager(app).cancelAll();
    Reminders.refresh(app, START - 59 * MIN, c -> times(false));
    assertEquals(0, shown().size());
    Reminders.remind(app, START - 10 * MIN);
    assertEquals("Class in 10 minutes", title(shown().get(0)));
    assertFalse((shown().get(0).flags & Notification.FLAG_INSISTENT) != 0);
    assertNull(next());
  }

  @Test
  public void theLastOneRingsLikeAnAlarmUntilStopped() {
    Reminders.refresh(app, START - 61 * MIN, c -> times(true));
    Reminders.remind(app, START - 60 * MIN);
    assertEquals("only the last one rings", 1, shown().size());
    Reminders.remind(app, START - 10 * MIN);
    assertEquals(2, shown().size());
    Notification ring = null;
    for (Notification n : shown()) if (Reminders.ALARM.equals(n.getChannelId())) ring = n;
    assertNotNull(ring);
    assertTrue((ring.flags & Notification.FLAG_INSISTENT) != 0);
    assertNull("calls alone fill the screen", ring.fullScreenIntent);
    assertEquals("Stop", String.valueOf(ring.actions[0].title));
    new ReminderReceiver().onReceive(app, new Intent(Reminders.STOP));
    assertEquals(1, shown().size());
    assertEquals(Reminders.CHANNEL, shown().get(0).getChannelId());
  }

  @Test
  public void aCancelledClassOrSigningOutEndsTheReminders() {
    Reminders.refresh(app, START - 61 * MIN, c -> times(true));
    Reminders.refresh(app, START - 60 * MIN, c -> new JSONObject("{\"reminders\":[60,10],\"alarm\":true,\"sessions\":[]}"));
    assertEquals(0, shown().size());
    assertNull(next());

    Reminders.refresh(app, START - 59 * MIN, c -> times(true));
    assertNotNull(next());
    Reminders.refresh(app, START - 10 * MIN, c -> null);
    assertEquals(0, shown().size());
    assertNull(next());
    Reminders.remind(app, START - 5 * MIN);
    assertEquals(0, shown().size());
  }

  @Test
  public void comesBackAfterARestartAndSkipsAClassLongBegun() {
    long starts = System.currentTimeMillis() + 90 * MIN;
    Reminders.refresh(app, System.currentTimeMillis(), c -> new JSONObject(times(false).toString().replace("" + START, "" + starts)));
    Shadows.shadowOf((AlarmManager) app.getSystemService(Context.ALARM_SERVICE)).getScheduledAlarms().clear();
    new ReminderReceiver().onReceive(app, new Intent(Intent.ACTION_BOOT_COMPLETED));
    assertEquals(Long.valueOf(starts - 60 * MIN), next());
    Reminders.remind(app, starts + 6 * MIN);
    assertEquals(0, shown().size());
  }

  @Test
  public void stillRemindsWhereAndroidDoesNotAllowExactAlarms() {
    ShadowAlarmManager.setCanScheduleExactAlarms(false);
    Reminders.refresh(app, START - 120 * MIN, c -> times(false));
    assertEquals(Long.valueOf(START - 60 * MIN), next());
    assertEquals(android.os.Build.VERSION.SDK_INT < 31, Reminders.onTime(app));
  }

  @Test
  public void saysTheTimeLeftInWords() {
    assertEquals("now", Reminders.until(0));
    assertEquals("in 1 minute", Reminders.until(MIN));
    assertEquals("in 3 hours", Reminders.until(180 * MIN));
    assertEquals("in 1 day", Reminders.until(1440 * MIN));
  }
}
