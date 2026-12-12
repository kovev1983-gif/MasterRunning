package ru.vergin42.sport;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.CookieManager;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class HealthSyncJob extends JobService {
    static final String BACKGROUND = "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND";
    private static final String ENDPOINT = BuildConfig.APP_URL + "api/auth/health-runs";
    private static final int JOB = 4243;
    private static final Pattern SESSION = Pattern.compile("(?:^|;\\s*)(virgin42_session=[A-Za-z0-9_-]{43})(?:;|$)");
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static String running;
    private volatile JobParameters currentJob;

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("running-health", MODE_PRIVATE);
    }

    static boolean canRead(Context context) {
        if (Build.VERSION.SDK_INT < 34) return prefs(context).getBoolean("readAccess",false);
        return context.checkSelfPermission("android.permission.health.READ_EXERCISE") == PackageManager.PERMISSION_GRANTED
            && context.checkSelfPermission("android.permission.health.READ_DISTANCE") == PackageManager.PERMISSION_GRANTED;
    }

    static boolean backgroundAccess(Context context) {
        return Build.VERSION.SDK_INT < 34 ? prefs(context).getBoolean("backgroundAccess",false)
            : context.checkSelfPermission(BACKGROUND) == PackageManager.PERMISSION_GRANTED;
    }

    static void updateAccess(Context context, boolean read, boolean background) {
        if (prefs(context).contains("owner")) {
            prefs(context).edit().putBoolean("readAccess",read).putBoolean("backgroundAccess",background).apply();
            schedule(context);
        }
    }

    // The session stays in the WebView cookie store. A new login needs fresh consent.
    private static String cookie() {
        String cookies = CookieManager.getInstance().getCookie(ENDPOINT);
        if (cookies == null) return null;
        Matcher match = SESSION.matcher(cookies);
        return match.find() ? match.group(1) : null;
    }

    private static String digest(String value) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(hash);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static boolean enable(Context context, String owner, boolean background) {
        String session = cookie();
        if (session == null) return false;
        prefs(context).edit().clear().putString("owner",owner).putString("session",digest(session))
            .putString("connection",UUID.randomUUID().toString())
            .putBoolean("readAccess",true).putBoolean("backgroundAccess",background).apply();
        schedule(context);
        return true;
    }

    static void disconnect(Context context) {
        prefs(context).edit().clear().apply();
        context.getSystemService(JobScheduler.class).cancel(JOB);
    }

    static void schedule(Context context) {
        JobScheduler jobs = context.getSystemService(JobScheduler.class);
        if (!prefs(context).contains("owner") || !canRead(context) || !backgroundAccess(context)) {
            jobs.cancel(JOB);
            return;
        }
        if (jobs.getPendingJob(JOB) == null) {
            try {
                jobs.schedule(new JobInfo.Builder(JOB,new ComponentName(context,HealthSyncJob.class))
                    .setPeriodic(TimeUnit.HOURS.toMillis(1)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true).build());
            } catch (IllegalStateException | SecurityException ignored) {
                // Some system builds allow foreground reads only.
            }
        }
    }

    static JSONObject status(Context context) throws JSONException {
        SharedPreferences p = prefs(context);
        String owner = p.getString("owner",null);
        boolean scheduled = context.getSystemService(JobScheduler.class).getPendingJob(JOB) != null;
        String problem = PhoneWorkouts.problem(context);
        return new JSONObject().put("source","health-connect")
            .put("available",problem == null).put("problem",problem)
            .put("accountId",owner).put("connected",owner != null)
            .put("busy",running != null && running.equals(p.getString("connection",null)))
            .put("background",scheduled && canRead(context) && backgroundAccess(context))
            .put("needsAccess",owner != null && !canRead(context))
            .put("updatedAt",p.getLong("updatedAt",0))
            .put("inserted",p.getInt("inserted",0)).put("duplicates",p.getInt("duplicates",0))
            .put("skipped",p.getInt("skipped",0)).put("error",p.getString("error",null));
    }

    static void sync(Context context, boolean full, BooleanSupplier stopped, Runnable finished) {
        Context app = context.getApplicationContext();
        SharedPreferences p = prefs(app);
        String connection = p.getString("connection",null), owner = p.getString("owner",null);
        if (connection == null || connection.equals(running) || !canRead(app)) {
            finished.run();
            return;
        }
        String session = cookie();
        if (session == null || !digest(session).equals(p.getString("session",null))) {
            disconnect(app);
            finished.run();
            return;
        }
        long last = p.getLong("updatedAt",0), now = System.currentTimeMillis();
        if (!full && now >= last && now - last < TimeUnit.MINUTES.toMillis(2)) {
            finished.run();
            return;
        }
        running = connection;
        p.edit().remove("error").apply();
        BooleanSupplier cancelled = () -> stopped.getAsBoolean() || !connection.equals(p.getString("connection",null));
        worker.execute(() -> {
            Result result = new Result();
            try {
                Instant end = Instant.ofEpochMilli(now);
                Instant since = end.minus(29,ChronoUnit.DAYS);
                Instant overlap = Instant.ofEpochMilli(last).minus(2,ChronoUnit.DAYS);
                if (!full && overlap.isAfter(since) && overlap.isBefore(end)) since = overlap;
                read(app,since,end,context instanceof HealthSyncJob,cancelled,owner,session,result);
            } catch (ExpiredSession e) {
                result.expired = true;
            } catch (SecurityException e) {
                result.error = MasterLanguage.text("Разреши MasterRunning читать тренировки и дистанцию в Health Connect.", "Allow MasterRunning to read workouts and distance in Health Connect.");
            } catch (IOException e) {
                result.error = MasterLanguage.text("Сервер недоступен. Повторим синхронизацию при подключении.", "Server unavailable. Sync will resume when connected.");
            } catch (Exception e) {
                result.error = MasterLanguage.text("Не удалось прочитать Health Connect. Проверь разрешения и повтори.", "Couldn’t read Health Connect. Check permissions and try again.");
            }
            new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> {
                if (connection.equals(running)) running = null;
                if (!cancelled.getAsBoolean()) {
                    if (result.expired) {
                        disconnect(app);
                        p.edit().putString("error",MasterLanguage.text("Сеанс истёк. Подключи Health Connect снова.", "Session expired. Reconnect Health Connect.")).apply();
                    } else if (result.error != null) {
                        p.edit().putString("error",result.error).apply();
                    } else {
                        p.edit().putLong("updatedAt",now).putInt("inserted",result.inserted)
                            .putInt("duplicates",result.duplicates).putInt("skipped",result.skipped)
                            .remove("error").apply();
                    }
                }
                finished.run();
            });
        });
    }

    private static class Result {
        int inserted, duplicates, skipped;
        boolean expired;
        String error;
    }

    private static void read(Context app, Instant start, Instant end, boolean background, BooleanSupplier cancelled,
                             String owner, String session, Result result) throws Exception {
        class Batch implements PhoneWorkouts.Receiver {
            JSONArray runs = new JSONArray();
            @Override public void accept(JSONObject run) throws Exception {
                if (run == null) { result.skipped++; return; }
                runs.put(run);
                if (runs.length() == 8) flush();
            }
            void flush() throws Exception {
                if (runs.length() == 0 || cancelled.getAsBoolean()) return;
                send(runs,owner,session,result);
                runs = new JSONArray();
            }
        }
        Batch batch = new Batch();
        PhoneWorkouts.read(app,start,end,background,cancelled,batch);
        batch.flush();
    }

    private static final class ExpiredSession extends Exception {}

    private static void send(JSONArray batch, String owner, String session, Result result) throws Exception {
        byte[] body = new JSONObject().put("provider","health-connect").put("accountId",owner)
            .put("runs",batch).toString().getBytes(StandardCharsets.UTF_8);
        HttpURLConnection http = (HttpURLConnection)new URL(ENDPOINT).openConnection();
        http.setInstanceFollowRedirects(false);
        http.setConnectTimeout(10000);
        http.setReadTimeout(15000);
        http.setUseCaches(false);
        http.setRequestMethod("POST");
        http.setRequestProperty("Cookie",session);
        http.setRequestProperty("Content-Type","application/json");
        http.setDoOutput(true);
        try {
            try (OutputStream out = http.getOutputStream()) { out.write(body); }
            int code = http.getResponseCode();
            if (code == 401 || code == 409) throw new ExpiredSession();
            if (code != 200) throw new IOException();
            try (InputStream in = http.getInputStream()) {
                ByteArrayOutputStream response = new ByteArrayOutputStream();
                byte[] buffer = new byte[512];
                int n;
                while ((n = in.read(buffer)) != -1) {
                    if (response.size()+n > 4096) throw new IOException();
                    response.write(buffer,0,n);
                }
                JSONObject receipt = new JSONObject(response.toString("UTF-8"));
                result.inserted += receipt.getInt("inserted");
                result.duplicates += receipt.getInt("duplicates");
            }
        } finally { http.disconnect(); }
    }

    @Override public boolean onStartJob(JobParameters params) {
        if (!canRead(this) || !backgroundAccess(this) || !prefs(this).contains("owner")) return false;
        currentJob = params;
        sync(this,false,()->currentJob != params,()->{
            if (currentJob == params) {
                currentJob = null;
                jobFinished(params,false);
            }
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        if (params == currentJob) currentJob = null;
        return false;
    }
}
