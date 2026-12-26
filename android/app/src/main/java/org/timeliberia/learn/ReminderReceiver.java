package org.timeliberia.learn;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** A reminder is due, its alarm is stopped, or Android has forgotten the alarm (a restart, an update). */
public class ReminderReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    String action = intent.getAction();
    if (Reminders.STOP.equals(action)) {
      Reminders.quiet(context);
    } else if (Reminders.DUE.equals(action)) {
      // First ask whether the class is still on; without a connection the kept times count.
      PendingResult work = goAsync();
      new Thread(() -> {
        try {
          Reminders.refresh(context, System.currentTimeMillis(), Reminders::fromPlatform);
        } finally {
          if (work != null) work.finish();
        }
      }).start();
    } else if (action != null) {
      Reminders.remind(context, System.currentTimeMillis());
    }
  }
}
