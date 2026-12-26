package org.timeliberia.learn;

import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import android.text.format.DateFormat;
import android.webkit.CookieManager;
import androidx.core.app.NotificationCompat;
import java.io.IOException;
import java.util.Date;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reminds a person that their class starts soon. The platform gives the coming classes and when the
 * person wants to be told; the phone keeps them, so it works with the app closed and with no
 * internet. One alarm is set at a time, for the next reminder.
 */
final class Reminders {
  static final String CHANNEL = "class-reminders";
  static final String ALARM = "class-alarm";
  static final String DUE = "org.timeliberia.learn.CLASS_SOON";
  static final String STOP = "org.timeliberia.learn.STOP_ALARM";
  private static final int SOON = 5;
  private static final int RINGING = 6;
  private static final int RING_MS = 60_000;
  private static final long MINUTE = 60_000;
  /** A phone that was off or asleep still tells of a class that has only just begun. */
  private static final long LATE_MS = 5 * MINUTE;
  private static final String TIMES = "times";
  private static final String UNTIL = "until";

  private Reminders() {}

  static SharedPreferences store(Context context) {
    return context.getSharedPreferences("reminders", Context.MODE_PRIVATE);
  }

  static JSONObject fromPlatform(Context context) throws IOException, JSONException {
    // Signed out: known without asking, so it also holds with no internet.
    String cookie = CookieManager.getInstance().getCookie("https://" + WebActivity.HOST);
    if (cookie == null || !cookie.contains("session_token")) return null;
    return Calls.ask(context, "/api/class-times");
  }

  /** Asks for the coming classes, tells of any that are due, and sets the alarm for the next. */
  static synchronized void refresh(Context context, long now, Calls.Lookup lookup) {
    try {
      JSONObject times = lookup.now(context);
      if (times == null) {
        store(context).edit().clear().apply();
        manager(context).cancel(alarm(context));
        return;
      }
      SharedPreferences.Editor to = store(context).edit().putString(TIMES, times.toString());
      // The first time, reminders from before are not repeated.
      if (!store(context).contains(UNTIL)) to.putLong(UNTIL, now);
      to.apply();
    } catch (IOException | JSONException e) {
      // No connection: the times it already has are used.
    }
    remind(context, now);
  }

  /** Works only from what the phone has kept. */
  static synchronized void remind(Context context, long now) {
    long since = store(context).getLong(UNTIL, now);
    long next = Long.MAX_VALUE;
    try {
      String kept = store(context).getString(TIMES, null);
      if (kept == null) return;
      JSONObject times = new JSONObject(kept);
      JSONArray before = times.getJSONArray("reminders");
      JSONArray sessions = times.getJSONArray("sessions");
      long last = Long.MAX_VALUE;
      for (int i = 0; i < before.length(); i++) last = Math.min(last, before.getLong(i));
      for (int s = 0; s < sessions.length(); s++) {
        JSONObject session = sessions.getJSONObject(s);
        long starts = session.getLong("startsAt");
        boolean due = false;
        boolean ring = false;
        for (int i = 0; i < before.length(); i++) {
          long at = starts - before.getLong(i) * MINUTE;
          if (at > now) {
            next = Math.min(next, at);
          } else if (at > since) {
            due = true;
            ring = ring || before.getLong(i) == last;
          }
        }
        if (due && now <= starts + LATE_MS) show(context, session, now, ring && times.optBoolean("alarm"));
      }
    } catch (JSONException e) {
      // The platform gives them again when the app is next opened.
      store(context).edit().remove(TIMES).apply();
    }
    store(context).edit().putLong(UNTIL, now).apply();
    if (next == Long.MAX_VALUE) manager(context).cancel(alarm(context));
    else set(context, next);
  }

  /** Whether Android lets the app remind exactly on time. From Android 14 the person allows it. */
  static boolean onTime(Context context) {
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager(context).canScheduleExactAlarms();
  }

  @SuppressLint("MissingPermission")
  private static void set(Context context, long at) {
    try {
      if (onTime(context)) {
        manager(context).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(context));
        return;
      }
    } catch (SecurityException e) {
      // Taken back in this very moment.
    }
    manager(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(context));
  }

  private static PendingIntent alarm(Context context) {
    return PendingIntent.getBroadcast(context, 0, new Intent(context, ReminderReceiver.class).setAction(DUE),
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

  private static AlarmManager manager(Context context) {
    return (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
  }

  static String until(long ms) {
    long minutes = Math.round(ms / (double) MINUTE);
    if (minutes < 1) return "now";
    if (minutes < 60) return "in " + minutes + (minutes == 1 ? " minute" : " minutes");
    long hours = Math.round(minutes / 60.0);
    if (hours < 24) return "in " + hours + (hours == 1 ? " hour" : " hours");
    long days = Math.round(hours / 24.0);
    return "in " + days + (days == 1 ? " day" : " days");
  }

  private static void channels(Context context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    NotificationManager to = Calls.manager(context);
    to.createNotificationChannel(new NotificationChannel(CHANNEL, "Class reminders", NotificationManager.IMPORTANCE_HIGH));
    NotificationChannel ringing = new NotificationChannel(ALARM, "Class alarm", NotificationManager.IMPORTANCE_HIGH);
    ringing.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    ringing.enableVibration(true);
    ringing.setVibrationPattern(new long[] {0, 600, 400, 600, 400});
    to.createNotificationChannel(ringing);
  }

  @SuppressLint("MissingPermission")
  private static void show(Context context, JSONObject session, long now, boolean ring) throws JSONException {
    if (!Calls.mayNotify(context)) return;
    channels(context);
    String id = session.getString("id");
    long starts = session.getLong("startsAt");
    String title = ("PRACTICAL".equals(session.optString("kind")) ? "Practical session " : "Class ") + until(starts - now);
    String text = session.optString("title") + " · " + session.optString("course") + " · " + DateFormat.getTimeFormat(context).format(new Date(starts));
    String path = session.optString("href", "/dashboard");
    PendingIntent open = PendingIntent.getActivity(context, id.hashCode(),
        new Intent(Intent.ACTION_VIEW, Uri.parse("https://" + WebActivity.HOST + (path.startsWith("/") ? path : "/dashboard")), context, WebActivity.class),
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    // With an alarm this one stays, silent, after the ringing has stopped.
    Calls.manager(context).notify(id, SOON, new NotificationCompat.Builder(context, CHANNEL)
        .setSmallIcon(R.drawable.ic_notification)
        .setColor(Color.parseColor("#435E25"))
        .setContentTitle(title)
        .setContentText(text)
        .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
        .setCategory(NotificationCompat.CATEGORY_REMINDER)
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setDefaults(NotificationCompat.DEFAULT_ALL)
        .setSilent(ring)
        .setContentIntent(open)
        .setAutoCancel(true)
        .build());
    if (!ring) return;
    PendingIntent stop = PendingIntent.getBroadcast(context, id.hashCode(),
        new Intent(context, ReminderReceiver.class).setAction(STOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    Notification ringing = new NotificationCompat.Builder(context, ALARM)
        .setSmallIcon(R.drawable.ic_notification)
        .setColor(Color.parseColor("#435E25"))
        .setContentTitle(title)
        .setContentText(text)
        .setCategory(NotificationCompat.CATEGORY_ALARM)
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), AudioManager.STREAM_ALARM)
        .setVibrate(new long[] {0, 600, 400, 600, 400})
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setContentIntent(open)
        .setDeleteIntent(stop)
        .addAction(0, "Stop", stop)
        .addAction(0, "Open class", open)
        .setAutoCancel(true)
        .setTimeoutAfter(RING_MS)
        .build();
    // The sound repeats until it is stopped, for a minute at most.
    ringing.flags |= Notification.FLAG_INSISTENT;
    Calls.manager(context).notify(id, RINGING, ringing);
  }

  /** Stops the alarm sound; the silent reminder stays. */
  static void quiet(Context context) {
    NotificationManager to = Calls.manager(context);
    for (StatusBarNotification shown : to.getActiveNotifications()) {
      if (shown.getId() == RINGING) to.cancel(shown.getTag(), RINGING);
    }
  }
}
