package dev.chrisbridewell.householdmanager;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.HashMap;
import java.util.Map;

/** Draws reminders itself (rather than letting Firebase) so a reminder about one task can carry Mark complete, Snooze and Dismiss. */
final class ReminderNotifications {

    private static final String OLD_SILENT_REMINDER_CHANNEL = "task-reminders";
    private static final long[] REMINDER_VIBRATION = { 0, 120, 80, 120, 80, 400 };
    private static final int SUMMARY_NOTIFICATION_ID = 1;
    static final String SNOOZE = "dev.chrisbridewell.householdmanager.SNOOZE_TASK";
    static final String EXTRA_NOTIFICATION_ID = "notificationId";

    private ReminderNotifications() {}

    static void createChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;

        NotificationChannel channel = new NotificationChannel(
            context.getString(R.string.reminder_channel_id),
            "Task reminders",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.enableVibration(true);
        channel.setVibrationPattern(REMINDER_VIBRATION);
        channel.setSound(
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
            new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .build()
        );

        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(channel);
        notifications.deleteNotificationChannel(OLD_SILENT_REMINDER_CHANNEL);
    }

    static void show(Context context, String messageId, Map<String, String> data) {
        if (!canNotify(context)) return;
        createChannel(context);

        String taskId = data.get("taskId");
        boolean aboutOneTask = taskId != null && data.get("householdId") != null && data.get("boardId") != null;
        int id = aboutOneTask ? taskId.hashCode() : SUMMARY_NOTIFICATION_ID;

        NotificationCompat.Builder notification = new NotificationCompat.Builder(context, context.getString(R.string.reminder_channel_id))
            .setSmallIcon(R.drawable.ic_stat_task)
            .setContentTitle(data.get("title"))
            .setContentText(data.get("body"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(data.get("body")))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVibrate(REMINDER_VIBRATION)
            .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))
            .setAutoCancel(true)
            .setContentIntent(openApp(context, id, messageId, data, null));

        if (aboutOneTask) {
            notification
                .addAction(R.drawable.ic_stat_task, context.getString(R.string.reminder_mark_complete), act(context, id, ReminderActionReceiver.COMPLETE, data))
                .addAction(R.drawable.ic_stat_task, context.getString(R.string.reminder_snooze), openApp(context, id, messageId, data, SNOOZE))
                .addAction(R.drawable.ic_stat_task, context.getString(R.string.reminder_dismiss), act(context, id, ReminderActionReceiver.DISMISS, data));
        }

        NotificationManagerCompat.from(context).notify(id, notification.build());
    }

    static Notification completing(Context context, String title) {
        return new NotificationCompat.Builder(context, context.getString(R.string.reminder_channel_id))
            .setSmallIcon(R.drawable.ic_stat_task)
            .setContentTitle(title)
            .setContentText(context.getString(R.string.reminder_completing))
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setProgress(0, 0, true)
            .build();
    }

    static void showCompleting(Context context, int id, String title) {
        if (canNotify(context)) NotificationManagerCompat.from(context).notify(id, completing(context, title));
    }

    /** Replaces the reminder with one that opens the task, so the person can finish it in the app. */
    static void showCompleteFailed(Context context, int id, Map<String, Object> input) {
        if (!canNotify(context)) return;
        Map<String, String> data = new HashMap<>();
        for (Map.Entry<String, Object> entry : input.entrySet()) {
            if (entry.getValue() instanceof String) data.put(entry.getKey(), (String) entry.getValue());
        }
        Notification notification = new NotificationCompat.Builder(context, context.getString(R.string.reminder_channel_id))
            .setSmallIcon(R.drawable.ic_stat_task)
            .setContentTitle(context.getString(R.string.reminder_complete_failed_title))
            .setContentText(data.get("title"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(context.getString(R.string.reminder_complete_failed, data.get("title"))))
            .setSilent(true)
            .setAutoCancel(true)
            .setContentIntent(openApp(context, id, null, data, null))
            .build();
        NotificationManagerCompat.from(context).notify(id, notification);
    }

    private static boolean canNotify(Context context) {
        return (
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        );
    }

    static void cancel(Context context, int id) {
        NotificationManagerCompat.from(context).cancel(id);
    }

    /** Carries the message the way Firebase does, so the push plugin reports the tap to the web app, which opens `path` (with the snooze picker open for Snooze). */
    private static PendingIntent openApp(Context context, int id, String messageId, Map<String, String> data, String action) {
        Intent intent = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        for (Map.Entry<String, String> entry : data.entrySet()) intent.putExtra(entry.getKey(), entry.getValue());
        intent.putExtra("google.message_id", messageId != null ? messageId : String.valueOf(System.currentTimeMillis()));
        if (SNOOZE.equals(action)) {
            intent.setAction(SNOOZE).putExtra(EXTRA_NOTIFICATION_ID, id).putExtra("path", data.get("path") + "?snooze=1");
        }
        return PendingIntent.getActivity(context, id, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent act(Context context, int id, String action, Map<String, String> data) {
        Intent intent = new Intent(context, ReminderActionReceiver.class).setAction(action).putExtra(EXTRA_NOTIFICATION_ID, id);
        for (String key : ReminderCompleteWorker.TASK_KEYS) intent.putExtra(key, data.get(key));
        return PendingIntent.getBroadcast(context, id, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
