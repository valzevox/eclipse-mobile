package io.github.cloverscripts.muriel;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * App update for Android: download the new APK in the background (progress in a notification and in the page),
 * check it (size, sha512 from latest.json, package name, versionCode, signing certificate), then let the user
 * open the system installer, from the page or from the notification.
 *
 * Why not open the installer as soon as the download ends: Android 10+ blocks an activity started while the app
 * is in the background ("Background activity launch blocked"), without any error for the caller, so a download
 * that finished while the user was in another app installed nothing. The installer is only opened from a user
 * tap: the page's Install button (app in front) or the notification (a PendingIntent, allowed from background).
 * Music is never stopped here.
 */
final class AppUpdater {
    interface Listener { void onState(JSONObject state); }

    static final String CHANNEL = "eclipse_updates";
    static final int NOTIFICATION_ID = 4711;
    private static final String PREFS = "eclipse_update";

    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static volatile String state = "idle"; // idle | downloading | verifying | ready | failed
    private static volatile int percent = 0;
    private static volatile String error = "";
    private static volatile String version = "";
    private static volatile Listener listener;

    private AppUpdater() {}

    static void setListener(Listener l) { listener = l; }

    static boolean canInstall(Context ctx) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ctx.getPackageManager().canRequestPackageInstalls();
    }

    /** Opens "Install unknown apps" for this package. The page checks again when the app comes back. */
    static void openInstallPermissionSettings(Context ctx) {
        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    }

    static synchronized JSONObject status(Context ctx) {
        if (!"downloading".equals(state) && !"verifying".equals(state)) {
            SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String readyVer = p.getString("ready_version", "");
            File f = readyVer.isEmpty() ? null : apkFile(ctx, readyVer);
            if (f != null && f.exists() && isNewerThanInstalled(ctx, f)) {
                state = "ready";
                version = readyVer;
                percent = 100;
            } else if ("ready".equals(state)) {
                state = "idle";
            }
        }
        return snapshot(ctx);
    }

    /** Starts (or joins) the download of one version. Safe to call again while it runs. */
    static synchronized void start(Context ctx, String url, String sha512, String ver, long size) {
        Context app = ctx.getApplicationContext();
        if (("downloading".equals(state) || "verifying".equals(state)) && ver.equals(version)) {
            emit(app);
            return;
        }
        JSONObject st = status(app);
        if ("ready".equals(st.optString("state")) && ver.equals(version)) {
            showReadyNotification(app);
            emit(app);
            return;
        }
        version = ver;
        state = "downloading";
        percent = 0;
        error = "";
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("expected_sha512", sha512 == null ? "" : sha512)
            .putString("ready_version", "")
            .commit();
        emit(app);
        worker.execute(() -> download(app, url, sha512, ver, size));
    }

    private static void download(Context ctx, String urlString, String sha512, String ver, long size) {
        File part = new File(apkFile(ctx, ver).getPath() + ".part");
        File done = apkFile(ctx, ver);
        cleanOldFiles(ctx, ver);
        HttpURLConnection conn = null;
        try {
            long have = part.exists() ? part.length() : 0;
            if (size > 0 && have > size) { part.delete(); have = 0; }
            conn = (HttpURLConnection) new URL(urlString).openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", "Eclipse-Updater");
            if (have > 0) conn.setRequestProperty("Range", "bytes=" + have + "-");
            int code = conn.getResponseCode();
            if (code != 200 && code != 206) throw new Exception("HTTP " + code);
            boolean append = resumeAppends(have, code);
            if (!append) have = 0; // server ignored the Range: start the file again (never append a whole file)
            long body = conn.getContentLengthLong();
            long total = body > 0 ? body + have : size;
            try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(part, append)) {
                byte[] buf = new byte[64 * 1024];
                long got = have;
                long lastEmit = 0;
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                    got += n;
                    long now = System.currentTimeMillis();
                    if (now - lastEmit > 400) {
                        lastEmit = now;
                        percent = total > 0 ? (int) Math.min(99, got * 100 / total) : 0;
                        emit(ctx);
                    }
                }
                out.getFD().sync();
            }
            state = "verifying";
            emit(ctx);
            if (size > 0 && part.length() != size) {
                part.delete();
                throw new Exception("size " + part.length() + " != " + size);
            }
            if (sha512 != null && !sha512.isEmpty() && !sha512.equals(sha512Base64(part))) {
                part.delete();
                throw new SecurityException("sha512 mismatch");
            }
            verifyApk(ctx, part);
            if (done.exists()) done.delete();
            if (!part.renameTo(done)) throw new Exception("rename failed");
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("ready_version", ver).commit();
            percent = 100;
            state = "ready";
            showReadyNotification(ctx);
            emit(ctx);
        } catch (Exception e) {
            if (e instanceof SecurityException) part.delete();
            state = "failed";
            error = String.valueOf(e.getMessage());
            showFailedNotification(ctx);
            emit(ctx);
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** HTTP Range guard (Rule 12.3): only a 206 answer to a Range request continues the .part file. */
    static boolean resumeAppends(long have, int code) {
        return have > 0 && code == 206;
    }

    /** Opens the system installer for the verified APK. Call only from a user tap with the app in front. */
    static void install(Context ctx) throws Exception {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String ver = p.getString("ready_version", "");
        File f = ver.isEmpty() ? null : apkFile(ctx, ver);
        if (f == null || !f.exists()) throw new IllegalStateException("NO_UPDATE_FILE");
        if (!canInstall(ctx)) throw new IllegalStateException("PERMISSION_NEEDED");
        String expected = p.getString("expected_sha512", "");
        if (!expected.isEmpty() && !expected.equals(sha512Base64(f))) { // re-hash right before use (Rule 12.9)
            f.delete();
            throw new SecurityException("sha512 mismatch");
        }
        verifyApk(ctx, f);
        ctx.startActivity(installIntent(ctx, f));
    }

    static Intent installIntent(Context ctx, File f) {
        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", f);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        return i;
    }

    private static File apkFile(Context ctx, String ver) {
        File dir = new File(ctx.getCacheDir(), "updates");
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, "eclipse-" + ver.replaceAll("[^0-9A-Za-z.]", "") + ".apk");
    }

    private static void cleanOldFiles(Context ctx, String keepVer) {
        File[] files = new File(ctx.getCacheDir(), "updates").listFiles();
        if (files == null) return;
        String keep = apkFile(ctx, keepVer).getName();
        for (File f : files) if (!f.getName().startsWith(keep)) f.delete();
        new File(ctx.getCacheDir(), "update.apk").delete(); // file of the old updater
    }

    static String sha512Base64(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-512");
        try (InputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) md.update(buf, 0, n);
        }
        return Base64.encodeToString(md.digest(), Base64.NO_WRAP);
    }

    private static boolean isNewerThanInstalled(Context ctx, File f) {
        try { verifyApk(ctx, f); return true; } catch (Exception e) { return false; }
    }

    /** Package name, strictly greater versionCode and the same signing certificate as the installed app. */
    @SuppressWarnings("deprecation")
    static void verifyApk(Context ctx, File apk) throws Exception {
        PackageManager pm = ctx.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo archive = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (archive == null) throw new Exception("corrupt APK");
        String pkg = ctx.getPackageName();
        if (!pkg.equals(archive.packageName)) throw new SecurityException("packageName mismatch: " + archive.packageName);
        PackageInfo current = pm.getPackageInfo(pkg, flags);
        long cur = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? current.getLongVersionCode() : current.versionCode;
        long next = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? archive.getLongVersionCode() : archive.versionCode;
        if (next <= cur) throw new IllegalStateException("versionCode must be greater: target=" + next + ", current=" + cur);
        if (!sameSigner(signers(current), signers(archive))) {
            throw new SecurityException("signature mismatch: APK signing certificate does not match installed app");
        }
    }

    @SuppressWarnings("deprecation")
    private static Signature[] signers(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            SigningInfo s = info.signingInfo;
            if (s == null) return null;
            return s.hasMultipleSigners() ? s.getApkContentsSigners() : s.getSigningCertificateHistory();
        }
        return info.signatures;
    }

    private static boolean sameSigner(Signature[] a, Signature[] b) {
        if (a == null || b == null) return false;
        for (Signature x : a) for (Signature y : b) if (x.equals(y)) return true;
        return false;
    }

    // ---- page + notification -------------------------------------------------------------------------------

    private static JSONObject snapshot(Context ctx) {
        JSONObject o = new JSONObject();
        try {
            o.put("state", state);
            o.put("percent", percent);
            o.put("version", version);
            o.put("error", error);
            o.put("canInstall", canInstall(ctx));
        } catch (Exception ignored) {}
        return o;
    }

    private static void emit(Context ctx) {
        if ("downloading".equals(state) || "verifying".equals(state)) showProgressNotification(ctx);
        Listener l = listener;
        if (l != null) l.onState(snapshot(ctx));
    }

    private static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null && nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "App updates", NotificationManager.IMPORTANCE_LOW);
                ch.setDescription("Download progress and install of new Eclipse versions");
                nm.createNotificationChannel(ch);
            }
        }
    }

    private static PendingIntent openApp(Context ctx) {
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (launch == null) launch = new Intent();
        return PendingIntent.getActivity(ctx, 1, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void post(Context ctx, NotificationCompat.Builder b) {
        try {
            ensureChannel(ctx);
            NotificationManagerCompat.from(ctx).notify(NOTIFICATION_ID, b.build());
        } catch (SecurityException ignored) {
            // POST_NOTIFICATIONS refused (Android 13+): the page still shows progress and the Install button
        }
    }

    private static void showProgressNotification(Context ctx) {
        boolean verifying = "verifying".equals(state);
        post(ctx, new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Downloading Eclipse v" + version)
            .setContentText(verifying ? "Checking the file…" : percent + "%")
            .setProgress(100, percent, verifying || percent == 0)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setContentIntent(openApp(ctx)));
    }

    private static void showReadyNotification(Context ctx) {
        File f = apkFile(ctx, version);
        PendingIntent install;
        try {
            // A notification tap may open an activity even while the app is in the background.
            install = PendingIntent.getActivity(ctx, 2, installIntent(ctx, f),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        } catch (Exception e) {
            install = openApp(ctx);
        }
        if (!canInstall(ctx)) install = openApp(ctx); // the page asks for "Install unknown apps" first
        post(ctx, new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("Eclipse v" + version + " is ready")
            .setContentText("Tap to install the update")
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(install)
            .addAction(android.R.drawable.stat_sys_download_done, "Install", install));
    }

    private static void showFailedNotification(Context ctx) {
        post(ctx, new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_notify_error)
            .setContentTitle("Eclipse update failed")
            .setContentText("Open Eclipse to try again")
            .setAutoCancel(true)
            .setContentIntent(openApp(ctx)));
    }
}
