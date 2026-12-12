package dev.chrisbridewell.householdmanager;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Mark complete hands the task to ReminderCompleteWorker, which has network access and retries; Dismiss only clears the notification. */
public class ReminderActionReceiver extends BroadcastReceiver {

    static final String COMPLETE = "dev.chrisbridewell.householdmanager.COMPLETE_TASK";
    static final String DISMISS = "dev.chrisbridewell.householdmanager.DISMISS_TASK";

    @Override
    public void onReceive(Context context, Intent intent) {
        int notificationId = intent.getIntExtra(ReminderNotifications.EXTRA_NOTIFICATION_ID, 0);
        if (DISMISS.equals(intent.getAction())) {
            ReminderNotifications.cancel(context, notificationId);
            return;
        }
        if (!COMPLETE.equals(intent.getAction())) return;

        ReminderNotifications.showCompleting(context, notificationId, intent.getStringExtra("title"));
        ReminderCompleteWorker.enqueue(context, intent, notificationId);
    }
}
