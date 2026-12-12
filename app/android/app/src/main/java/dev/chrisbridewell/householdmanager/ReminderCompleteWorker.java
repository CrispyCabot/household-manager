package dev.chrisbridewell.householdmanager;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.ForegroundInfo;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.OutOfQuotaPolicy;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.messaging.FirebaseMessaging;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.json.JSONException;
import org.json.JSONObject;

/** Completes a task from its reminder's Mark complete button, as the signed-in member, retrying until the phone is back online. */
public class ReminderCompleteWorker extends Worker {

    private static final String TAG = "ReminderComplete";
    private static final int TIMEOUT_MS = 20000;
    private static final int MAX_ATTEMPTS = 6;
    static final String[] TASK_KEYS = { "householdId", "boardId", "taskId", "title", "body", "path", "pushToken" };

    public ReminderCompleteWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    static void enqueue(Context context, Intent intent, int notificationId) {
        Data.Builder input = new Data.Builder().putInt(ReminderNotifications.EXTRA_NOTIFICATION_ID, notificationId);
        for (String key : TASK_KEYS) input.putString(key, intent.getStringExtra(key));

        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(ReminderCompleteWorker.class)
            .setInputData(input.build())
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.SECONDS)
            .build();
        WorkManager.getInstance(context).enqueueUniqueWork("complete-" + intent.getStringExtra("taskId"), ExistingWorkPolicy.KEEP, request);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        Data input = getInputData();
        int notificationId = input.getInt(ReminderNotifications.EXTRA_NOTIFICATION_ID, 0);

        Outcome outcome = Outcome.TRY_AGAIN;
        for (String token : pushTokens(input)) {
            outcome = complete(context, input, token);
            if (outcome != Outcome.REFUSED) break;
        }
        if (outcome == Outcome.DONE) {
            ReminderNotifications.cancel(context, notificationId);
            return Result.success();
        }
        if (outcome == Outcome.TRY_AGAIN && getRunAttemptCount() + 1 < MAX_ATTEMPTS) return Result.retry();
        ReminderNotifications.showCompleteFailed(context, notificationId, input.getKeyValueMap());
        return Result.failure();
    }

    /** Only needed where expedited work runs as a foreground service (before Android 12). */
    @NonNull
    @Override
    public ForegroundInfo getForegroundInfo() {
        int notificationId = getInputData().getInt(ReminderNotifications.EXTRA_NOTIFICATION_ID, 0);
        return new ForegroundInfo(notificationId, ReminderNotifications.completing(getApplicationContext(), getInputData().getString("title")));
    }

    private enum Outcome { DONE, TRY_AGAIN, REFUSED }

    private static Outcome complete(Context context, Data input, String pushToken) {
        ReminderAccount account = ReminderAccount.load(context);
        if (account == null) {
            Log.w(TAG, "no signed-in account saved on this phone");
            return Outcome.REFUSED;
        }

        String path =
            "/v1/households/" + Uri.encode(input.getString("householdId")) +
            "/boards/" + Uri.encode(input.getString("boardId")) +
            "/tasks/" + Uri.encode(input.getString("taskId")) +
            "/complete";
        HttpURLConnection connection = null;
        try {
            String credential = phoneCredential(account.sub, pushToken);
            connection = (HttpURLConnection) new URL(account.apiUrl + path).openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setRequestProperty("Authorization", "Bearer " + credential);
            connection.setDoOutput(true);
            connection.setFixedLengthStreamingMode(0);
            connection.getOutputStream().close();
            int status = connection.getResponseCode();
            if ((status >= 200 && status < 300) || status == 404) return Outcome.DONE;
            Log.w(TAG, "complete failed with HTTP " + status);
            return status == 408 || status == 429 || status >= 500 ? Outcome.TRY_AGAIN : Outcome.REFUSED;
        } catch (Exception e) {
            Log.w(TAG, "complete failed", e);
            return Outcome.TRY_AGAIN;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /** The token the reminder was sent to (the one the API has on file) first, then this phone's current one. */
    private static Set<String> pushTokens(Data input) {
        Set<String> tokens = new LinkedHashSet<>();
        String sentTo = input.getString("pushToken");
        if (sentTo != null && !sentTo.isEmpty()) tokens.add(sentTo);
        try {
            tokens.add(Tasks.await(FirebaseMessaging.getInstance().getToken(), TIMEOUT_MS, TimeUnit.MILLISECONDS));
        } catch (Exception e) {
            Log.w(TAG, "could not read this phone's push token", e);
        }
        return tokens;
    }

    /** Matches api/src/phoneCredential.ts. */
    private static String phoneCredential(String sub, String firebaseToken) throws JSONException {
        String json = new JSONObject().put("sub", sub).put("token", firebaseToken).toString();
        return "phone_" + Base64.encodeToString(json.getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }
}
