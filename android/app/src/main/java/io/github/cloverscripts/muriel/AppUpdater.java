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
import java.util.regex.Matcher;
import java.util.regex.Pattern;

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
    private static final int MAX_REDIRECTS = 5;
    private static final Pattern CONTENT_RANGE_PATTERN =
        Pattern.compile("^bytes\\s+(\\d+)-(\\d+)/(\\d+)$", Pattern.CASE_INSENSITIVE);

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

    static boolean isValidSha512Base64(String value) {
        if (value == null) return false;
        String trimmed = value.trim();
        if (trimmed.isEmpty()) return false;
        try {
            byte[] decoded = Base64.decode(trimmed, Base64.NO_WRAP);
            return decoded.length == 64 && Base64.encodeToString(decoded, Base64.NO_WRAP).equals(trimmed);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    static long[] parseContentRange(String header) {
        if (header == null) return null;
        Matcher m = CONTENT_RANGE_PATTERN.matcher(header.trim());
        if (!m.matches()) return null;
        try {
            long start = Long.parseLong(m.group(1));
            long end = Long.parseLong(m.group(2));
            long total = Long.parseLong(m.group(3));
            if (start < 0 || end < start || total <= 0 || end >= total) return null;
            return new long[] { start, end, total };
        } catch (NumberFormatException e) {
            return null;
        }
    }

    static synchronized JSONObject status(Context ctx) {
        if (!"downloading".equals(state) && !"verifying".equals(state)) {
            SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String readyVer = p.getString("ready_version", "");
            String expectedSha512 = p.getString("expected_sha512", "");
            File f = readyVer.isEmpty() ? null : apkFile(ctx, readyVer);
            if (f != null && f.exists() && isValidSha512Base64(expectedSha512) && isNewerThanInstalled(ctx, f)) {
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
        String expectedSha512 = sha512 == null ? "" : sha512.trim();
        if (url == null || !url.startsWith("https://")) {
            failStart(app, ver, "https url required");
            return;
        }
        if (size <= 0) {
            failStart(app, ver, "invalid size");
            return;
        }
        if (!isValidSha512Base64(expectedSha512)) {
            failStart(app, ver, "missing sha512");
            return;
        }
        if (("downloading".equals(state) || "verifying".equals(state)) && ver.equals(version)) {
            emit(app);
            return;
        }
        JSONObject st = status(app);
        if ("ready".equals(st.optString("state")) && ver.equals(version)) {
            String stored = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("expected_sha512", "");
            if (expectedSha512.equals(stored.trim())) {
                showReadyNotification(app);
                emit(app);
                return;
            }
        }
        version = ver;
        state = "downloading";
        percent = 0;
        error = "";
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("expected_sha512", expectedSha512)
            .putString("ready_version", "")
            .commit();
        emit(app);
        worker.execute(() -> download(app, url, expectedSha512, ver, size));
    }

    private static void failStart(Context ctx, String ver, String message) {
        version = ver == null ? "" : ver;
        state = "failed";
        percent = 0;
        error = message;
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("expected_sha512", "")
            .putString("ready_version", "")
            .commit();
        showFailedNotification(ctx);
        emit(ctx);
    }

    private static void download(Context ctx, String urlString, String sha512, String ver, long size) {
        File part = new File(apkFile(ctx, ver).getPath() + ".part");
        File done = apkFile(ctx, ver);
        cleanOldFiles(ctx, ver);
        HttpURLConnection conn = null;
        try {
            if (urlString == null || !urlString.startsWith("https://")) {
                part.delete();
                throw new SecurityException("https url required");
            }
            if (size <= 0) {
                part.delete();
                throw new SecurityException("invalid size");
            }
            if (sha512 == null || sha512.trim().isEmpty() || !isValidSha512Base64(sha512)) {
                part.delete();
                throw new SecurityException("missing sha512");
            }
            sha512 = sha512.trim();
            long have = part.exists() ? part.length() : 0;
            if (have > size) { part.delete(); have = 0; }

            URL currentUrl = new URL(urlString);
            if (!"https".equalsIgnoreCase(currentUrl.getProtocol())) {
                part.delete();
                throw new SecurityException("https url required");
            }

            int code = -1;
            for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
                conn = (HttpURLConnection) currentUrl.openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(false);
                conn.setRequestProperty("User-Agent", "Eclipse-Updater");
                if (have > 0) conn.setRequestProperty("Range", "bytes=" + have + "-");
                code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String location = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (location == null || location.trim().isEmpty()) {
                        throw new SecurityException("redirect missing Location header");
                    }
                    if (hop == MAX_REDIRECTS) {
                        throw new Exception("too many redirects");
                    }
                    URL nextUrl = new URL(currentUrl, location.trim());
                    if (!"https".equalsIgnoreCase(nextUrl.getProtocol())) {
                        part.delete();
                        throw new SecurityException("insecure redirect blocked");
                    }
                    currentUrl = nextUrl;
                    continue;
                }
                break;
            }
            if (conn != null && conn.getURL() != null && !"https".equalsIgnoreCase(conn.getURL().getProtocol())) {
                part.delete();
                throw new SecurityException("insecure redirect blocked");
            }
            if (code != 200 && code != 206) throw new Exception("HTTP " + code);
            boolean append = resumeAppends(have, code);
            if (code == 206) {
                String contentRange = conn.getHeaderField("Content-Range");
                long[] range = parseContentRange(contentRange);
                if (!append || range == null || range[0] != have || range[2] != size) {
                    part.delete();
                    throw new SecurityException("invalid Content-Range: " + contentRange);
                }
            } else {
                append = false;
                have = 0; // HTTP 200: restart .part from byte 0 (never append a full body)
            }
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
            if (part.length() != size) {
                part.delete();
                throw new Exception("size " + part.length() + " != " + size);
            }
            if (!sha512.equals(sha512Base64(part))) {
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

    /** HTTP Range guard: only a 206 answer to a Range request continues the .part file. */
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
        if (expected == null || expected.trim().isEmpty() || !isValidSha512Base64(expected)) {
            f.delete();
            p.edit().putString("ready_version", "").commit();
            throw new SecurityException("missing sha512");
        }
        expected = expected.trim();
        if (!expected.equals(sha512Base64(f))) { // re-hash right before use
            f.delete();
            p.edit().putString("ready_version", "").commit();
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
                NotificationChannel ch = new NotificationChannel(CHANNEL, Words.get(ctx, "App updates"), NotificationManager.IMPORTANCE_LOW);
                ch.setDescription(Words.get(ctx, "Download progress and install of new Eclipse versions"));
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
            .setContentTitle(Words.get(ctx, "Downloading Eclipse v{0}").replace("{0}", version))
            .setContentText(verifying ? Words.get(ctx, "Checking the file…") : percent + "%")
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
            .setContentTitle(Words.get(ctx, "Eclipse v{0} is ready").replace("{0}", version))
            .setContentText(Words.get(ctx, "Tap to install the update"))
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(install)
            .addAction(android.R.drawable.stat_sys_download_done, "Install", install));
    }

    private static void showFailedNotification(Context ctx) {
        post(ctx, new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_notify_error)
            .setContentTitle(Words.get(ctx, "Eclipse update failed"))
            .setContentText(Words.get(ctx, "Open Eclipse to try again"))
            .setAutoCancel(true)
            .setContentIntent(openApp(ctx)));
    }
}
