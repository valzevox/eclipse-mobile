package io.github.cloverscripts.muriel;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.PackageInfo;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;

import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import android.app.Dialog;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.Objects;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The phone's "now playing" controls for Android: a media session plus a playback notification, so
 * Muriel shows up in the notification shade, on the lock screen and in the quick-settings media
 * player, and headset / Bluetooth buttons work. Android's WebView doesn't do this for the page's
 * navigator.mediaSession the way iOS does. The page (mobile/media-controls.js) sends the song and
 * play state; button presses come back as "action" events.
 *
 * While a song plays, PlaybackService keeps the app in the foreground, so Android doesn't stop the
 * music in the background to save memory. Between two songs nothing plays while the next one downloads;
 * the page reports that as "loading", and the app stays in the foreground and awake for it.
 *
 * Android 16+ can also show the song as a "Live Update" (the island): see postIsland.
 */
@CapacitorPlugin(
        name = "MurielMedia",
        // asked for by allowIsland, once when the first song plays (media-controls.js) and from the island row.
        // Android 13+ is meant to show media notifications without it, but many phones hide them too (#25).
        permissions = {
                @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications"),
                // songs an earlier install saved in Music/Eclipse (savedSongs): Android 13+, and Android 11 and 12
                @Permission(strings = { Manifest.permission.READ_MEDIA_AUDIO }, alias = "songs"),
                @Permission(strings = { Manifest.permission.READ_EXTERNAL_STORAGE }, alias = "songsBefore13") })
public class MediaControlsPlugin extends Plugin {
    static final String CHANNEL = "playback";
    static final int NOTIFICATION_ID = 7041;
    // The island at the top of the screen. vivo's Origin Island and OPPO's Fluid Cloud show music only from apps on
    // the maker's own list, hard-coded in the system, so Muriel's media notification never gets in there. What they
    // do take from any app is an Android 16 "Live Update" (a promoted ongoing notification, which can't be a media
    // one), so while a song plays one is posted beside the playback notification. Elsewhere it is a chip in the
    // status bar. Xiaomi's Super Island and Samsung's Now Bar show the playback notification by themselves.
    // vivo and iQOO read their own fields first (VivoIsland); a Live Update is only the next try there.
    static final String ISLAND_CHANNEL = "island";
    static final int ISLAND_ID = 7042;
    // several updates come together on a song change, and Android drops an app's posts beyond a few a second
    static final long ISLAND_DELAY_MS = 500;
    // vivo's island: another channel, because an existing one can't be made more important
    static final String VIVO_CHANNEL = "island_vivo";
    // when vivo's answer to a notification is there to read
    static final long VIVO_ANSWER_MS = 1500;
    // OriginOS 5 (Android 15) brought the island
    static final int VIVO_MIN_SDK = 35;
    // the phone's maker: "vivo" (iQOO too), "oplus" (OPPO, OnePlus, realme), "xiaomi" (Redmi, POCO), "samsung",
    // "honor" or "other"
    static final String VENDOR = vendor();
    // vivo, OPPO and Xiaomi islands don't run the Live Update's clock; they show its short text, so that's the title
    static final boolean ISLAND_SHOWS_TEXT = "vivo".equals(VENDOR) || "oplus".equals(VENDOR) || "xiaomi".equals(VENDOR);
    static final int ART_SIZE = 320;
    // paused: CPU and Wi-Fi are let go after this
    static final long LOCK_RELEASE_MS = 15_000;
    // re-taken on every update while playing; only a page that stopped talking lets it run out
    static final long WAKE_LOCK_MS = 30 * 60 * 1000;

    // read by PlaybackService
    static volatile MediaControlsPlugin instance;
    static volatile Notification notification;
    // a song is playing or the next one is on its way
    static volatile boolean playing;

    private MediaSessionCompat session;
    private final ExecutorService artLoader = Executors.newSingleThreadExecutor();
    private String title = "";
    private String artist = "";
    private String album = "";
    private long durationMs = 0;
    private String artworkUrl = "";
    private Bitmap artwork;
    // the extra buttons beside previous / next (Android 13+: in the quick-settings and lock-screen player)
    static final String CUSTOM_SHUFFLE = "io.github.cloverscripts.muriel.SHUFFLE";
    static final String CUSTOM_REPEAT = "io.github.cloverscripts.muriel.REPEAT";
    private boolean shuffle;
    private String repeat = "off"; // "off", "all" (the playlist) or "one" (the song)
    private String ticker = "";
    private String lastTickerPosted = "";

    static boolean tickerIsNew(String ticker, String lastPosted) {
        return ticker != null && !ticker.isEmpty() && !ticker.equals(lastPosted);
    }
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable releaseLater = this::releaseLocks;
    // the page's play state at the last update: the Live Update's clock runs from it
    boolean nowPlaying;
    private long positionMs;
    private long positionAt;
    private float rate = 1f;
    // the island setting from the page: "on", "off" or "auto" (on for vivo)
    private String islandMode = "auto";
    // swiped away: not posted again until the music stops
    private volatile boolean islandDismissed;
    // what the Live Update should show (null: none) and what it shows; the second only on the main thread
    private volatile Island islandWanted;
    private Island islandShown;
    private boolean islandChannel;
    // vivo: the way being tried, first to last; each refusal goes one on (until the app starts again)
    private static final int VIVO_BUTTONS = 0, VIVO_PLAIN = 1, VIVO_LIVE = 2;
    private volatile int vivoWay = Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA ? VIVO_BUTTONS : VIVO_PLAIN;
    // it took one: a later refusal is about too many at once, not about Eclipse
    private volatile boolean vivoAccepted;
    private int vivoOrder;
    private final Runnable vivoAnswer = this::readVivoAnswer;
    private final Runnable islandPost = this::postIsland;

    @Override
    public void load() {
        instance = this;
        Context ctx = getContext();
        // A Google session left in the WebView cookie jar by an earlier sign-in (before it was cleared after login)
        // would ride along on every anonymous YouTube request the in-app server makes: see clearLoginCookieJar.
        clearLoginCookieJar();
        // Keep Capacitor's default cookie handler (CapacitorCookies installs the WebView CookieManager for every native
        // request). Turning it off (a null default cookie handler) made YouTube refuse the official-audio stream on
        // phones even signed out: the music video with its intro played and the lyrics ran ahead. Only the sign-in
        // session must stay out of the jar, which clearLoginCookieJar() takes care of.
        playbackChannel(ctx);
        // vivo said no to this version of Eclipse on this version of the phone's system: not asked again at every start
        if ("vivo".equals(VENDOR) && refusedBefore(ctx)) vivoWay = VIVO_LIVE;
        // one left by an app that was stopped without cleaning up
        try { cancelIsland(ctx.getSystemService(NotificationManager.class)); } catch (Exception ignored) {}
        session = new MediaSessionCompat(ctx, "Eclipse");
        session.setCallback(new MediaSessionCompat.Callback() {
            @Override public void onPlay() { start("play"); }
            @Override public void onPause() { send("pause", -1); }
            @Override public void onStop() { send("pause", -1); }
            @Override public void onSkipToNext() { start("next"); }
            @Override public void onSkipToPrevious() { start("prev"); }
            @Override public void onSeekTo(long pos) { send("seek", pos / 1000.0); }
            @Override public void onCustomAction(String action, android.os.Bundle extras) {
                if (CUSTOM_SHUFFLE.equals(action)) send("shuffle", -1);
                else if (CUSTOM_REPEAT.equals(action)) send("repeat", -1);
            }
        });
    }

    // the repeat button: dim when off, lit for the playlist, lit with a 1 for the song
    private int repeatIcon() {
        return "one".equals(repeat) ? R.drawable.ic_repeat_one_on : "all".equals(repeat) ? R.drawable.ic_repeat_on : R.drawable.ic_repeat_off;
    }

    private String repeatLabel() {
        return "one".equals(repeat) ? "Repeat this song" : "all".equals(repeat) ? "Repeat playlist" : "Repeat off";
    }

    void send(String action, double position) {
        JSObject data = new JSObject();
        data.put("action", action);
        if (position >= 0) data.put("position", position);
        notifyListeners("action", data);
    }

    // play / next / previous from the notification, the lock screen or a headset: each starts a song.
    // Paused for a while, Muriel may no longer be in the foreground, and Android 15+ only lets apps in the
    // foreground play (the song stopped again right away). Such a button press may bring the app back into
    // the foreground, so that happens first.
    void start(String action) {
        if (!playing) {
            playing = true;
            holdLocks();
            refreshNotification();
        }
        send(action, -1);
    }

    @PluginMethod
    public void update(PluginCall call) {
        title = call.getString("title", "");
        artist = call.getString("artist", "");
        album = call.getString("album", "");
        durationMs = (long) (call.getDouble("duration", 0.0) * 1000);
        positionMs = (long) (call.getDouble("position", 0.0) * 1000);
        positionAt = System.currentTimeMillis();
        nowPlaying = Boolean.TRUE.equals(call.getBoolean("playing", false));
        boolean loading = !nowPlaying && Boolean.TRUE.equals(call.getBoolean("loading", false));
        rate = call.getFloat("rate", 1f);
        shuffle = Boolean.TRUE.equals(call.getBoolean("shuffle", false));
        repeat = call.getString("repeat", "off");
        ticker = call.getString("ticker", "");
        if (!"all".equals(repeat) && !"one".equals(repeat)) repeat = "off";
        islandMode = call.getString("island", "auto");
        if (!"on".equals(islandMode) && !"off".equals(islandMode)) islandMode = "auto";
        String art = call.getString("artwork", "");
        if (art == null) art = "";
        if (!art.equals(artworkUrl)) {
            artworkUrl = art;
            artwork = null;
            handler.post(() -> IslandOverlay.setArt(artwork));
            loadArtwork(art);
        }
        playing = nowPlaying || loading;
        if (playing) holdLocks();
        else {
            handler.removeCallbacks(releaseLater);
            handler.postDelayed(releaseLater, LOCK_RELEASE_MS);
        }

        session.setMetadata(metadata());
        session.setPlaybackState(new PlaybackStateCompat.Builder()
                .setActions(PlaybackStateCompat.ACTION_PLAY | PlaybackStateCompat.ACTION_PAUSE
                        | PlaybackStateCompat.ACTION_PLAY_PAUSE | PlaybackStateCompat.ACTION_STOP
                        | PlaybackStateCompat.ACTION_SKIP_TO_NEXT | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
                        | PlaybackStateCompat.ACTION_SEEK_TO)
                .setState(nowPlaying ? PlaybackStateCompat.STATE_PLAYING
                                : loading ? PlaybackStateCompat.STATE_BUFFERING : PlaybackStateCompat.STATE_PAUSED,
                        positionMs, nowPlaying ? rate : 0f)
                // shuffle goes left of "previous", repeat right of "next"; lit when on
                .addCustomAction(new PlaybackStateCompat.CustomAction.Builder(CUSTOM_SHUFFLE,
                        shuffle ? "Shuffle on" : "Shuffle off", shuffle ? R.drawable.ic_shuffle_on : R.drawable.ic_shuffle_off).build())
                .addCustomAction(new PlaybackStateCompat.CustomAction.Builder(CUSTOM_REPEAT, repeatLabel(), repeatIcon()).build())
                .build());
        session.setActive(true);
        refreshNotification();
        call.resolve();
    }

    // A music video is on screen: leaving the app keeps it in a small window (MainActivity)
    @PluginMethod
    public void videoPip(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        if (getActivity() instanceof MainActivity) getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).setVideoPip(on));
        call.resolve();
    }

    // the page asks for it when nobody needs the caches (mobile/free-memory.js); the WebView listens for this call
    @PluginMethod
    public void trimMemory(PluginCall call) {
        if (getActivity() != null) getActivity().runOnUiThread(() -> getActivity().getApplication().onTrimMemory(android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL));
        call.resolve();
    }

    // mobile/session-vault.js: the key the signed-in accounts are encrypted with
    @PluginMethod
    public void sessionKey(PluginCall call) {
        try {
            JSObject r = new JSObject();
            r.put("key", SessionVault.key(getContext()));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("key store: " + e.getClass().getSimpleName());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        shutdown();
        call.resolve();
    }

    // For the island row in Settings (mobile-ui.js)
    @PluginMethod
    public void islandStatus(PluginCall call) {
        call.resolve(islandState());
    }

    // Turning the island on: asks for notifications if they're off (a Live Update is an ordinary notification, which
    // needs them), else opens the phone's switch for Live Updates if that is off (OPPO ships it off). Answers with
    // islandState; with settings: false it only asks, and never opens Settings.
    @PluginMethod
    public void allowIsland(PluginCall call) {
        // vivo and iQOO before OriginOS 5 have no island: no need to ask for notifications for it
        if ("vivo".equals(VENDOR) && !islandSupported()) {
            call.resolve(islandState());
            return;
        }
        boolean settings = !Boolean.FALSE.equals(call.getBoolean("settings", true));
        String pkg = getContext().getPackageName();
        if (!notificationsOn()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getActivity() != null
                    && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                    && getPermissionState("notifications") != PermissionState.DENIED) {
                requestPermissionForAlias("notifications", call, "notificationsAnswered");
                return;
            }
            // refused before, or turned off in Settings: only Settings can turn them back on
            if (settings) openSettings(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg), null);
        } else if (settings && Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA && !promotedOn()) {
            Intent promotion = new Intent("android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS").putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
            Intent app = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
            if ("oplus".equals(VENDOR)) {
                // ColorOS opens its whole notification page for this; the key makes it light up "Show Live Updates on Live Alerts"
                promotion.putExtra(":settings:fragment_args_key", "shown_as_live_alert_enable_key");
                app.putExtra(":settings:fragment_args_key", "shown_as_live_alert_enable_key");
            }
            // Honor has no page for it (there the notifications are the switch)
            openSettings(promotion, app);
        }
        call.resolve(islandState());
    }

    @PermissionCallback
    private void notificationsAnswered(PluginCall call) {
        if (call == null) return;
        try {
            call.resolve(islandState());
        } catch (Throwable ignored) {}
        // allow the system dialog to dismiss and the activity to resume foreground state before posting
        handler.postDelayed(() -> {
            try {
                refreshNotification();
            } catch (Throwable ignored) {}
        }, 200);
    }

    // Android 11+ hides the songs an earlier install of Eclipse saved in Music/Eclipse until the app may read music.
    // needed: this Android hides them; allowed: it may read them; with ask: true the phone asks, and when it no longer
    // does (refused twice) the app's page in Settings opens.
    @PluginMethod
    public void savedSongs(PluginCall call) {
        if (Boolean.TRUE.equals(call.getBoolean("ask", false)) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !songsAllowed()) {
            if (getPermissionState(songsAlias()) != PermissionState.DENIED) {
                requestPermissionForAlias(songsAlias(), call, "songsAnswered");
                return;
            }
            openSettings(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)), null);
        }
        call.resolve(songsState());
    }

    @PermissionCallback
    private void songsAnswered(PluginCall call) {
        if (call != null) call.resolve(songsState());
    }

    // The songs on this phone, for My files. ask: true brings up the phone's question (its settings after two refusals).
    @PluginMethod
    public void phoneSongs(PluginCall call) {
        if (songsAllowed()) { listPhoneSongs(call); return; }
        if (Boolean.TRUE.equals(call.getBoolean("ask", false))) {
            if (getPermissionState(songsAlias()) != PermissionState.DENIED) {
                requestPermissionForAlias(songsAlias(), call, "phoneSongsAnswered");
                return;
            }
            openSettings(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)), null);
        }
        call.resolve(new JSObject().put("allowed", false));
    }

    @PermissionCallback
    private void phoneSongsAnswered(PluginCall call) {
        if (call == null) return;
        if (songsAllowed()) listPhoneSongs(call);
        else call.resolve(new JSObject().put("allowed", false));
    }

    private void listPhoneSongs(PluginCall call) {
        final Context ctx = getContext().getApplicationContext();
        new Thread(() -> {
            try {
                call.resolve(new JSObject().put("allowed", true).put("songs", PhoneSongs.list(ctx)));
            } catch (Throwable e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        }, "phone-songs").start();
    }

    // the picture inside a song's file, kept small in the app's own folder; no path when there is none
    @PluginMethod
    public void phoneSongCover(PluginCall call) {
        final Context ctx = getContext().getApplicationContext();
        final String uri = call.getString("uri", "");
        final String id = call.getString("id", "");
        new Thread(() -> {
            JSObject r = new JSObject();
            String path = PhoneSongs.cover(ctx, uri, id);
            if (path != null) r.put("path", path);
            call.resolve(r);
        }, "phone-song-cover").start();
    }

    private static String songsAlias() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? "songs" : "songsBefore13";
    }

    private boolean songsAllowed() {
        String p = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
        return ContextCompat.checkSelfPermission(getContext(), p) == PackageManager.PERMISSION_GRANTED;
    }

    private JSObject songsState() {
        JSObject r = new JSObject();
        r.put("needed", Build.VERSION.SDK_INT >= Build.VERSION_CODES.R);
        r.put("allowed", songsAllowed());
        return r;
    }

    private JSObject islandState() {
        boolean supported = islandSupported();
        JSObject r = new JSObject();
        r.put("supported", supported);
        r.put("vendor", VENDOR);
        r.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
        r.put("brand", Build.BRAND != null ? Build.BRAND : "");
        r.put("model", Build.MODEL != null ? Build.MODEL : "");
        Context ctx = getContext();
        String pkgName = ctx != null ? ctx.getPackageName() : "";
        r.put("packageName", pkgName);
        String flavor = "com.valzevox.eclipsemobile".equals(pkgName)
            ? "universal"
            : ("com.spotify.music".equals(pkgName) ? "legacy-vivo" : "unknown");
        r.put("flavor", flavor);
        try {
            if (ctx != null) {
                PackageInfo pInfo = ctx.getPackageManager().getPackageInfo(pkgName, 0);
                r.put("versionName", pInfo.versionName != null ? pInfo.versionName : "");
                long vCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? pInfo.getLongVersionCode() : pInfo.versionCode;
                r.put("versionCode", vCode);
            }
        } catch (Exception ignored) {}
        r.put("defaultOn", supported && "vivo".equals(VENDOR));
        r.put("notifications", notificationsOn());
        // vivo's own fields don't need the switch for Live Updates
        r.put("promoted", supported && (("vivo".equals(VENDOR) && vivoWay < VIVO_LIVE) || promotedOn()));
        // vivo refused Eclipse's notification: only Eclipse's own island is left
        r.put("refused", "vivo".equals(VENDOR) && vivoWay >= VIVO_LIVE);
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("autostart", PhoneInfo.autostartPages(VENDOR) != null);
        if (ctx != null) {
            r.put("simCountry", PhoneInfo.simCountry(ctx));
            r.put("networkCountry", PhoneInfo.networkCountry(ctx));
        }
        return r;
    }

    private static String phoneVersion(Context ctx) {
        long app = 0;
        try { app = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).lastUpdateTime; } catch (Exception ignored) {}
        return Build.DISPLAY + "|" + app;
    }

    private static boolean refusedBefore(Context ctx) {
        return phoneVersion(ctx).equals(ctx.getSharedPreferences("eclipse_island", Context.MODE_PRIVATE).getString("refused_on", ""));
    }

    private static void rememberRefusal(Context ctx) {
        ctx.getSharedPreferences("eclipse_island", Context.MODE_PRIVATE).edit().putString("refused_on", phoneVersion(ctx)).apply();
    }

    private static void playbackChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        // made again under the same id only its name and words change
        NotificationChannel channel = new NotificationChannel(CHANNEL, Words.get(ctx, "Playback"), NotificationManager.IMPORTANCE_LOW);
        channel.setDescription(Words.get(ctx, "The song that's playing, with play, pause and skip"));
        channel.setShowBadge(false);
        ctx.getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    // the language changed: Eclipse's words outside the page follow
    @PluginMethod
    public void setWords(PluginCall call) {
        JSObject words = call.getObject("words", new JSObject());
        Context ctx = getContext();
        if (Words.set(ctx, words)) {
            try {
                playbackChannel(ctx);
                islandChannel = false;
                handler.post(() -> IslandOverlay.hide(ctx));
                refreshNotification();
                requestTileUpdate(ctx);
            } catch (Throwable ignored) {}
        }
        call.resolve();
    }

    // the maker's own page for apps that may keep running
    @PluginMethod
    public void openAutostart(PluginCall call) {
        JSObject r = new JSObject();
        r.put("opened", PhoneInfo.openAutostart(getActivity() != null ? getActivity() : getContext(), VENDOR));
        call.resolve(r);
    }

    @PluginMethod
    public void getAppEnvironment(PluginCall call) {
        call.resolve(islandState());
    }

    private boolean notificationsOn() {
        try { return NotificationManagerCompat.from(getContext()).areNotificationsEnabled(); } catch (Throwable e) { return true; }
    }

    // the user's switch for Live Updates (Android 16+); a phone that doesn't know it says false
    private boolean promotedOn() {
        try { return NotificationManagerCompat.from(getContext()).canPostPromotedNotifications(); } catch (Throwable e) { return false; }
    }

    private void openSettings(Intent first, Intent fallback) {
        Activity activity = getActivity();
        for (Intent i : new Intent[] { first, fallback }) {
            if (i == null) continue;
            try {
                if (activity != null) activity.startActivity(i);
                else getContext().startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return;
            } catch (Exception ignored) {}
        }
    }

    // Some phones (Xiaomi, Huawei, Samsung's "sleeping apps"...) stop background apps to save battery even
    // while they play music, unless the app is let off battery optimization.
    @PluginMethod
    public void backgroundStatus(PluginCall call) {
        JSObject r = new JSObject();
        r.put("unrestricted", unrestricted());
        call.resolve(r);
    }

    // answers once the system dialog is closed
    @PluginMethod
    public void allowBackground(PluginCall call) {
        if (unrestricted() || getActivity() == null) { backgroundStatus(call); return; }
        try {
            startActivityForResult(call, new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + getContext().getPackageName())), "backgroundAnswered");
        } catch (Exception e) {
            // no such dialog on this phone: the list in Settings instead
            try { getActivity().startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) {}
            getBridge().releaseCall(call);
            backgroundStatus(call);
        }
    }

    @ActivityCallback
    private void backgroundAnswered(PluginCall call, ActivityResult result) {
        if (call == null) return;
        getBridge().releaseCall(call);
        backgroundStatus(call);
    }

    // A song saved to Music/Muriel (mobile/shims/store.js) goes into the phone's media index right away, so music
    // apps list it: Android 10 and older only find new files at their next full scan. Takes a path or file:// URI.
    @PluginMethod
    public void scanFile(PluginCall call) {
        String path = call.getString("path", "");
        if (path != null && path.startsWith("file:")) path = Uri.parse(path).getPath();
        if (path == null || path.isEmpty()) {
            call.reject("no path");
            return;
        }
        MediaScannerConnection.scanFile(getContext(), new String[] { path }, null, null);
        call.resolve();
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.isEmpty()) {
            call.reject("no url");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("failed to open url: " + e.getMessage());
        }
    }

    @PluginMethod
    public void isPlaybackRunning(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("running", PlaybackService.running);
        ret.put("playing", playing);
        call.resolve(ret);
    }

    @PluginMethod
    public void persistPlaybackStateSync(PluginCall call) {
        try {
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences("eclipse_playback", Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit();
            String stateJson = call.getString("state", "{}");
            editor.putString("resume_state", stateJson);
            editor.putLong("saved_at", System.currentTimeMillis());
            boolean committed = editor.commit(); // synchronous commit directly to disk before installer kill
            JSObject res = new JSObject();
            res.put("ok", committed);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("failed to persist playback state: " + e.getMessage());
        }
    }

    private void verifyApkSecurity(Context context, java.io.File apkFile) throws Exception {
        AppUpdater.verifyApk(context, apkFile);
    }

    // ---- App update (AppUpdater does the work; see the note there on background installer launches) ----

    private void bindUpdater() {
        AppUpdater.setListener(state -> {
            try { notifyListeners("updateState", JSObject.fromJSONObject(state)); } catch (Exception ignored) {}
        });
    }

    @PluginMethod
    public void updateStatus(PluginCall call) {
        bindUpdater();
        try { call.resolve(JSObject.fromJSONObject(AppUpdater.status(getContext()))); }
        catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
    }

    @PluginMethod
    public void openInstallPermission(PluginCall call) {
        try {
            AppUpdater.openInstallPermissionSettings(getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject("failed to open settings: " + e.getMessage());
        }
    }

    // Everything the person made, in one file that outlives the app (DataMove.java)
    @PluginMethod
    public void saveData(PluginCall call) {
        String name = call.getString("name", "");
        String content = call.getString("content", "");
        new Thread(() -> {
            try {
                JSObject r = new JSObject();
                r.put("path", DataMove.save(getContext(), name, content));
                call.resolve(r);
            } catch (Exception e) {
                call.reject("not saved: " + e.getMessage());
            }
        }, "eclipse-save-data").start();
    }

    // The phone's file picker, opened in Download/Eclipse: its own start page often shows nothing at all
    @PluginMethod
    public void pickData(PluginCall call) {
        try { startActivityForResult(call, DataMove.pickIntent(), "dataPicked"); }
        catch (Exception e) { call.reject("no file picker: " + e.getMessage()); }
    }

    @ActivityCallback
    private void dataPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (uri == null) { call.resolve(new JSObject().put("canceled", true)); return; }
        new Thread(() -> {
            try { call.resolve(new JSObject().put("base64", DataMove.read(getContext(), uri))); }
            catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
        }, "eclipse-read-data").start();
    }

    @PluginMethod
    public void askUninstall(PluginCall call) {
        try {
            DataMove.askUninstall(getActivity() != null ? getActivity() : getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject("failed to open: " + e.getMessage());
        }
    }

    // Legacy downloadAndInstall is intentionally removed so updates cannot bypass AppUpdater SHA-512 verification.

    @PluginMethod
    public void startUpdate(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || !url.startsWith("https://")) { call.reject("invalid url: https required"); return; }
        String sha512 = call.getString("sha512", "");
        if (sha512 == null || sha512.trim().isEmpty() || !AppUpdater.isValidSha512Base64(sha512)) {
            call.reject("missing or invalid sha512");
            return;
        }
        Double size = call.getDouble("size", 0d);
        if (size == null || size.isNaN() || size.isInfinite() || size.longValue() <= 0) {
            call.reject("invalid size");
            return;
        }
        bindUpdater();
        AppUpdater.start(getContext(), url, sha512.trim(), call.getString("version", "0"), size.longValue());
        try { call.resolve(JSObject.fromJSONObject(AppUpdater.status(getContext()))); } catch (Exception e) { call.resolve(); }
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        try {
            Context ctx = getActivity() != null ? getActivity() : getContext();
            AppUpdater.install(ctx);
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String filePath = call.getString("filePath", "");
        if (filePath == null || filePath.isEmpty()) {
            call.reject("no filePath");
            return;
        }
        String sha512 = call.getString("sha512", "");
        if (sha512 == null || sha512.trim().isEmpty() || !AppUpdater.isValidSha512Base64(sha512)) {
            call.reject("INTEGRITY_REQUIRED: use startUpdate with sha512");
            return;
        }

        try {
            Context context = getContext();
            java.io.File file = new java.io.File(filePath);
            if (!file.exists()) {
                java.io.File ext = new java.io.File(context.getExternalFilesDir(null), filePath);
                if (ext.exists()) file = ext;
                else {
                    java.io.File cache = new java.io.File(context.getCacheDir(), filePath);
                    if (cache.exists()) file = cache;
                }
            }
            if (!file.exists()) {
                call.reject("file not found: " + filePath);
                return;
            }

            if (!sha512.trim().equals(AppUpdater.sha512Base64(file))) {
                call.reject("sha512 mismatch");
                return;
            }

            // Fail-closed APK metadata and signer verification gate before launching installer
            verifyApkSecurity(context, file);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (!context.getPackageManager().canRequestPackageInstalls()) {
                    Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName()));
                    permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(permIntent);
                    call.reject("PERMISSION_NEEDED");
                    return;
                }
            }
            Uri apkUri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("failed to launch installer: " + e.getMessage());
        }
    }

    @PluginMethod
    public void fetchWithCookie(PluginCall call) {
        String urlStr = call.getString("url");
        String method = call.getString("method", "POST");
        String bodyStr = call.getString("body", "{}");
        JSObject headersObj = call.getObject("headers", new JSObject());
        // route: through RouteProxy (SoundCloud where its nearest servers are blocked); the body comes back as base64
        final boolean route = Boolean.TRUE.equals(call.getBoolean("route", false));
        if (urlStr == null || urlStr.isEmpty()) {
            call.reject("Missing url");
            return;
        }
        new Thread(() -> {
            try {
                okhttp3.OkHttpClient client = route ? routedClient() : new okhttp3.OkHttpClient.Builder()
                        .connectTimeout(15, java.util.concurrent.TimeUnit.SECONDS)
                        .readTimeout(15, java.util.concurrent.TimeUnit.SECONDS)
                        .build();
                okhttp3.Request.Builder reqBuilder = new okhttp3.Request.Builder().url(urlStr);
                if ("GET".equalsIgnoreCase(method) || "HEAD".equalsIgnoreCase(method)) {
                    if ("HEAD".equalsIgnoreCase(method)) reqBuilder.head(); else reqBuilder.get();
                } else {
                    // OkHttp sends the body's own type, whatever the header says: a form must not go out as JSON
                    String type = "application/json; charset=utf-8";
                    java.util.Iterator<String> names = headersObj.keys();
                    while (names.hasNext()) {
                        String name = names.next();
                        if ("content-type".equalsIgnoreCase(name)) type = headersObj.getString(name, type);
                    }
                    reqBuilder.post(okhttp3.RequestBody.create(bodyStr.getBytes(java.nio.charset.StandardCharsets.UTF_8), okhttp3.MediaType.parse(type)));
                }
                java.util.Iterator<String> keys = headersObj.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    String v = headersObj.getString(k);
                    if (v != null) reqBuilder.header(k, v);
                }
                try (okhttp3.Response response = client.newCall(reqBuilder.build()).execute()) {
                    int status = response.code();
                    JSObject ret = new JSObject();
                    ret.put("status", status);
                    if (route) ret.put("bodyBase64", response.body() != null ? android.util.Base64.encodeToString(response.body().bytes(), android.util.Base64.NO_WRAP) : "");
                    else ret.put("body", response.body() != null ? response.body().string() : "");
                    ret.put("url", response.request().url().toString());
                    JSObject respHeaders = new JSObject();
                    for (String name : response.headers().names()) {
                        if (!"set-cookie".equalsIgnoreCase(name)) respHeaders.put(name, response.header(name));
                    }
                    ret.put("headers", respHeaders);
                    // Google rotates session cookies (__Secure-1PSIDTS…) on responses; ytm-auth stores them back
                    com.getcapacitor.JSArray setCookies = new com.getcapacitor.JSArray();
                    for (String sc : response.headers("Set-Cookie")) setCookies.put(sc);
                    ret.put("setCookies", setCookies);
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject(e.getMessage(), e);
            }
        }).start();
    }

    private static okhttp3.OkHttpClient routedHttp;
    private static int routedPort = 0;

    // one client, so its connections are used again (a new one for every piece of a song took over a second each,
    // and a client with another ProxySelector does not share them); redirects out of SoundCloud's own names do not go through the proxy
    private static synchronized okhttp3.OkHttpClient routedClient() throws java.io.IOException {
        final int port = RouteProxy.start();
        if (routedHttp != null && routedPort == port) return routedHttp;
        routedPort = port;
        routedHttp = new okhttp3.OkHttpClient.Builder()
                .connectTimeout(25, java.util.concurrent.TimeUnit.SECONDS)
                .readTimeout(25, java.util.concurrent.TimeUnit.SECONDS)
                .proxySelector(new java.net.ProxySelector() {
            @Override
            public java.util.List<java.net.Proxy> select(java.net.URI uri) {
                boolean ours = "https".equals(uri.getScheme()) && RouteProxy.handles(uri.getHost());
                return java.util.Collections.singletonList(ours
                        ? new java.net.Proxy(java.net.Proxy.Type.HTTP, new java.net.InetSocketAddress("127.0.0.1", port))
                        : java.net.Proxy.NO_PROXY);
            }

            @Override
            public void connectFailed(java.net.URI uri, java.net.SocketAddress address, java.io.IOException e) {}
        }).build();
        return routedHttp;
    }

    // The sign-in page through RouteProxy: only SoundCloud's own names, only while the window is open.
    private static void routeWebView(Runnable then) {
        try {
            if (androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.PROXY_OVERRIDE)
                    && androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.PROXY_OVERRIDE_REVERSE_BYPASS)) {
                androidx.webkit.ProxyConfig.Builder rules = new androidx.webkit.ProxyConfig.Builder()
                        .addProxyRule("127.0.0.1:" + RouteProxy.start())
                        .setReverseBypassEnabled(true); // the names below use the proxy, everything else does not
                for (String d : RouteProxy.DOMAINS) rules.addBypassRule(d).addBypassRule("*." + d);
                androidx.webkit.ProxyController.getInstance().setProxyOverride(rules.build(), Runnable::run, then);
                return;
            }
        } catch (Exception ignored) {
            // the ordinary way, with LoginNotice when it fails
        }
        then.run();
    }

    private static void unrouteWebView() {
        try {
            if (androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.PROXY_OVERRIDE)) {
                androidx.webkit.ProxyController.getInstance().clearProxyOverride(Runnable::run, () -> {});
            }
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void openGoogleLogin(PluginCall call) {
        final boolean freshSession = Boolean.TRUE.equals(call.getBoolean("freshSession", false));
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity is not available");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                Dialog loginDialog = new Dialog(activity, android.R.style.Theme_DeviceDefault_NoActionBar_Fullscreen);
                FrameLayout layout = new FrameLayout(activity);
                layout.setLayoutParams(new ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));

                WebView webView = new WebView(activity);
                webView.setLayoutParams(new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));

                WebSettings webSettings = webView.getSettings();
                webSettings.setJavaScriptEnabled(true);
                webSettings.setDomStorageEnabled(true);
                webSettings.setDatabaseEnabled(true);
                webSettings.setSupportMultipleWindows(false);
                webSettings.setJavaScriptCanOpenWindowsAutomatically(true);

                // Use a clean mobile Chrome user agent so Google login does not complain about embedded WebViews
                String defaultUa = webSettings.getUserAgentString();
                String cleanUa = defaultUa.replace("; wv", "").replaceAll("Version\\/[0-9.]+\\s", "");
                webSettings.setUserAgentString(cleanUa);

                CookieManager cookieManager = CookieManager.getInstance();
                cookieManager.setAcceptCookie(true);
                cookieManager.setAcceptThirdPartyCookies(webView, true);

                final boolean[] resolved = {false};

                webView.setWebViewClient(new WebViewClient() {
                    // Resolve only once Google has handed the session back to YouTube itself (not on
                    // accounts.google.com / accounts.youtube.com, where the .youtube.com cookies are not
                    // all set yet), and read the cookie jar for www.youtube.com so every auth cookie is there.
                    private void checkCookies(String url) {
                        if (resolved[0] || url == null) return;
                        String host = "";
                        try { host = Uri.parse(url).getHost(); } catch (Exception ignored) {}
                        if (host == null) return;
                        if (!(host.equals("music.youtube.com") || host.equals("www.youtube.com") || host.equals("m.youtube.com"))) return;
                        String cookies = cookieManager.getCookie("https://www.youtube.com");
                        String musicCookies = cookieManager.getCookie("https://music.youtube.com");
                        if ((cookies == null || cookies.isEmpty()) && musicCookies != null) cookies = musicCookies;
                        if (cookies == null) return;
                        String sapisid = "";
                        String sid = "";
                        String ssid = "";
                        for (String part : cookies.split(";")) {
                            String trimmed = part.trim();
                            if (trimmed.startsWith("SAPISID=")) sapisid = trimmed.substring(8);
                            else if (trimmed.startsWith("SID=")) sid = trimmed.substring(4);
                            else if (trimmed.startsWith("SSID=")) ssid = trimmed.substring(5);
                        }
                        if (sapisid.isEmpty() || (sid.isEmpty() && !cookies.contains("__Secure-3PSID="))) return;
                        resolved[0] = true;
                        cookieManager.flush();
                        JSObject ret = new JSObject();
                        ret.put("success", true);
                        ret.put("cookie", cookies);
                        ret.put("sapisid", sapisid);
                        ret.put("sid", sid);
                        ret.put("ssid", ssid);
                        if (loginDialog.isShowing()) {
                            loginDialog.dismiss();
                        }
                        // the cookie is handed to the server, which keeps its own copy per account and signs its
                        // requests itself; the jar must not keep it (see clearLoginCookieJar)
                        clearLoginCookieJar();
                        call.resolve(ret);
                    }

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        super.onPageFinished(view, url);
                        checkCookies(url);
                    }
                });

                loginDialog.setOnCancelListener(dialog -> {
                    if (!resolved[0]) {
                        resolved[0] = true;
                        clearLoginCookieJar();
                        JSObject ret = new JSObject();
                        ret.put("success", false);
                        ret.put("cancelled", true);
                        call.resolve(ret);
                    }
                });

                layout.addView(webView);
                loginDialog.setContentView(layout);
                loginDialog.show();

                String loginUrl = "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F";
                if (freshSession) {
                    // Signing in with another account: without this the WebView still held the previous
                    // Google session, so YouTube came back as the old account (or a mixed cookie jar).
                    // Each saved Eclipse account keeps its own copy of its cookie, so nothing is lost.
                    cookieManager.removeAllCookies(done -> {
                        cookieManager.flush();
                        webView.loadUrl(loginUrl);
                    });
                } else {
                    webView.loadUrl(loginUrl);
                }
            } catch (Exception ex) {
                call.reject("Failed to open login dialog: " + ex.getMessage());
            }
        });
    }

    // SoundCloud sign-in (Accounts page): soundcloud.com's own login page in a WebView; once it leaves the
    // oauth_token cookie, that token goes back to the page (which hands it to the in-app server) and the
    // jar is emptied again, like the Google login (see clearLoginCookieJar). That token lives one hour; the
    // oauth_refresh_token cookie next to it is what the in-app server gets new ones with (sc-account.js).
    @PluginMethod
    public void openSoundcloudLogin(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity is not available");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Dialog loginDialog = new Dialog(activity, android.R.style.Theme_DeviceDefault_NoActionBar_Fullscreen);
                FrameLayout layout = new FrameLayout(activity);
                WebView webView = new WebView(activity);
                webView.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                WebSettings ws = webView.getSettings();
                ws.setJavaScriptEnabled(true);
                ws.setDomStorageEnabled(true);
                ws.setDatabaseEnabled(true);
                // "Continue with Google / Facebook / Apple" opens a popup: without its own window it stayed white
                ws.setSupportMultipleWindows(true);
                ws.setJavaScriptCanOpenWindowsAutomatically(true);
                // same clean Chrome agent as the Google login: "Continue with Google" refuses embedded WebViews
                ws.setUserAgentString(ws.getUserAgentString().replace("; wv", "").replaceAll("Version\\/[0-9.]+\\s", ""));
                CookieManager cm = CookieManager.getInstance();
                cm.setAcceptCookie(true);
                cm.setAcceptThirdPartyCookies(webView, true);
                final boolean[] resolved = {false};
                final Handler poll = new Handler(Looper.getMainLooper());

                // a spinner while the page loads, and a reason with "Try again" when the network blocks SoundCloud
                final LoginNotice notice = new LoginNotice(activity, webView,
                        call.getString("blocked", "SoundCloud can't be reached on this network. Some internet providers block it. Switch to another network or turn on a VPN, then try again."),
                        call.getString("retry", "Try again"),
                        call.getString("close", "Close"),
                        () -> webView.loadUrl("https://soundcloud.com/signin"),
                        loginDialog::cancel);

                final int[] refreshWaits = {0};
                final Runnable[] check = new Runnable[1];
                check[0] = () -> {
                    if (resolved[0]) return;
                    // the phone site (m.soundcloud.com) may keep its own copy of the cookie
                    String cookies = cm.getCookie("https://soundcloud.com");
                    String mobileCookies = cm.getCookie("https://m.soundcloud.com");
                    if (mobileCookies != null) cookies = (cookies == null ? "" : cookies + "; ") + mobileCookies;
                    String token = "";
                    String refresh = "";
                    if (cookies != null) {
                        for (String part : cookies.split(";")) {
                            String t = part.trim();
                            if (t.startsWith("oauth_token=")) token = t.substring(12);
                            if (t.startsWith("oauth_refresh_token=")) refresh = t.substring(20);
                        }
                    }
                    // the two cookies may not be set in the same moment; without the second one after 5 s go on
                    if (token.isEmpty() || (refresh.isEmpty() && refreshWaits[0]++ < 5)) {
                        poll.postDelayed(check[0], 1000);
                        return;
                    }
                    resolved[0] = true;
                    JSObject ret = new JSObject();
                    ret.put("success", true);
                    ret.put("token", token);
                    ret.put("refresh", refresh);
                    if (loginDialog.isShowing()) loginDialog.dismiss();
                    clearLoginCookieJar();
                    call.resolve(ret);
                };

                webView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        super.onPageFinished(view, url);
                        notice.pageFinished();
                        poll.removeCallbacks(check[0]);
                        check[0].run();
                    }

                    @Override
                    public void onPageCommitVisible(WebView view, String url) {
                        super.onPageCommitVisible(view, url);
                        notice.pageVisible();
                    }

                    @Override
                    public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                        super.onReceivedError(view, request, error);
                        if (request.isForMainFrame()) notice.unreachable();
                    }
                });
                loginDialog.setOnCancelListener(dialog -> {
                    poll.removeCallbacks(check[0]);
                    if (!resolved[0]) {
                        resolved[0] = true;
                        clearLoginCookieJar();
                        JSObject ret = new JSObject();
                        ret.put("success", false);
                        ret.put("cancelled", true);
                        ret.put("unreachable", notice.isFailed());
                        call.resolve(ret);
                    }
                });
                loginDialog.setOnDismissListener(dialog -> {
                    poll.removeCallbacks(check[0]);
                    notice.close();
                    unrouteWebView();
                    try { webView.destroy(); } catch (Exception ignored) {}
                });
                final String popupUa = ws.getUserAgentString();
                webView.setWebChromeClient(new android.webkit.WebChromeClient() {
                    @Override
                    public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                        WebView popup = new WebView(activity);
                        popup.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                        WebSettings ps = popup.getSettings();
                        ps.setJavaScriptEnabled(true);
                        ps.setDomStorageEnabled(true);
                        ps.setSupportMultipleWindows(true);
                        ps.setJavaScriptCanOpenWindowsAutomatically(true);
                        ps.setUserAgentString(popupUa);
                        cm.setAcceptThirdPartyCookies(popup, true);
                        popup.setWebViewClient(new WebViewClient() {
                            @Override
                            public void onPageFinished(WebView v, String url) {
                                super.onPageFinished(v, url);
                                poll.removeCallbacks(check[0]);
                                check[0].run();
                            }
                        });
                        popup.setWebChromeClient(new android.webkit.WebChromeClient() {
                            @Override
                            public void onCloseWindow(WebView window) {
                                layout.removeView(window);
                                window.destroy();
                            }
                        });
                        layout.addView(popup);
                        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                        transport.setWebView(popup);
                        resultMsg.sendToTarget();
                        return true;
                    }
                });
                // Back closes an open popup first, then the login
                loginDialog.setOnKeyListener((dlg, keyCode, event) -> {
                    if (keyCode == android.view.KeyEvent.KEYCODE_BACK && event.getAction() == android.view.KeyEvent.ACTION_UP && layout.getChildCount() > 1) {
                        android.view.View top = layout.getChildAt(layout.getChildCount() - 1);
                        layout.removeView(top);
                        if (top instanceof WebView) ((WebView) top).destroy();
                        return true;
                    }
                    return false;
                });
                layout.addView(webView);
                // above the page and its popups, and not one of layout's children: Back counts those as popups
                FrameLayout root = new FrameLayout(activity);
                root.addView(layout);
                root.addView(notice.view());
                loginDialog.setContentView(root);
                loginDialog.show();
                // a Google session left from another sign-in must not decide which account this is
                cm.removeAllCookies(done -> {
                    cm.flush();
                    routeWebView(() -> { if (loginDialog.isShowing()) notice.open(); });
                });
            } catch (Exception ex) {
                call.reject("Failed to open login dialog: " + ex.getMessage());
            }
        });
    }

    // Spotify sign-in (Accounts page), the official way: the user's own Client ID, PKCE. Opens the authorize page
    // in the app; when Spotify sends the browser to the redirect address (http://127.0.0.1:<port>/..., nothing
    // listens there), that address is caught before it loads and handed back with its ?code=. The in-app server
    // swaps the code for tokens. The cookie jar is emptied afterwards.
    @PluginMethod
    public void openSpotifyLogin(PluginCall call) {
        // no authUrl = web session: sign in on accounts.spotify.com, then hand back the sp_dc cookie of open.spotify.com
        final boolean webMode = call.getString("authUrl", "").isEmpty();
        final String authUrl = webMode ? "https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F" : call.getString("authUrl", "");
        final String redirect = webMode ? "http://127.0.0.1:0/none" : call.getString("redirect", "");
        if (!authUrl.startsWith("https://accounts.spotify.com/") || !redirect.startsWith("http://127.0.0.1:")) {
            call.reject("Bad Spotify sign-in address");
            return;
        }
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity is not available");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Dialog loginDialog = new Dialog(activity, android.R.style.Theme_DeviceDefault_NoActionBar_Fullscreen);
                FrameLayout layout = new FrameLayout(activity);
                WebView webView = new WebView(activity);
                webView.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                WebSettings ws = webView.getSettings();
                ws.setJavaScriptEnabled(true);
                ws.setDomStorageEnabled(true);
                ws.setSupportMultipleWindows(true);
                ws.setJavaScriptCanOpenWindowsAutomatically(true);
                ws.setUserAgentString(ws.getUserAgentString().replace("; wv", "").replaceAll("Version\\/[0-9.]+\\s", ""));
                CookieManager cm = CookieManager.getInstance();
                cm.setAcceptCookie(true);
                cm.setAcceptThirdPartyCookies(webView, true);
                final boolean[] resolved = {false};

                final java.util.function.Function<String, Boolean> catchRedirect = (url) -> {
                    if (url == null || !url.startsWith(redirect)) return false;
                    if (!resolved[0]) {
                        resolved[0] = true;
                        JSObject ret = new JSObject();
                        ret.put("success", true);
                        ret.put("url", url);
                        if (loginDialog.isShowing()) loginDialog.dismiss();
                        clearLoginCookieJar();
                        call.resolve(ret);
                    }
                    return true;
                };
                WebViewClient client = new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, android.webkit.WebResourceRequest request) {
                        return catchRedirect.apply(request.getUrl().toString());
                    }
                    @Override
                    public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                        if (catchRedirect.apply(url)) { view.stopLoading(); return; }
                        super.onPageStarted(view, url, favicon);
                    }
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        super.onPageFinished(view, url);
                        if (!webMode || resolved[0] || url == null || !url.startsWith("https://open.spotify.com")) return;
                        String sp = null;
                        String all = cm.getCookie("https://open.spotify.com");
                        if (all != null) for (String part : all.split(";")) {
                            String kv = part.trim();
                            if (kv.startsWith("sp_dc=")) sp = kv.substring(6);
                        }
                        if (sp == null || sp.length() < 20) return;
                        resolved[0] = true;
                        JSObject ret = new JSObject();
                        ret.put("success", true);
                        ret.put("cookie", sp);
                        if (loginDialog.isShowing()) loginDialog.dismiss();
                        clearLoginCookieJar();
                        call.resolve(ret);
                    }
                };
                webView.setWebViewClient(client);
                webView.setWebChromeClient(new android.webkit.WebChromeClient() {
                    @Override
                    public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                        WebView popup = new WebView(activity);
                        popup.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                        WebSettings ps = popup.getSettings();
                        ps.setJavaScriptEnabled(true);
                        ps.setDomStorageEnabled(true);
                        ps.setSupportMultipleWindows(true);
                        ps.setJavaScriptCanOpenWindowsAutomatically(true);
                        ps.setUserAgentString(ws.getUserAgentString());
                        cm.setAcceptThirdPartyCookies(popup, true);
                        popup.setWebViewClient(client);
                        popup.setWebChromeClient(new android.webkit.WebChromeClient() {
                            @Override
                            public void onCloseWindow(WebView window) {
                                layout.removeView(window);
                                window.destroy();
                            }
                        });
                        layout.addView(popup);
                        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                        transport.setWebView(popup);
                        resultMsg.sendToTarget();
                        return true;
                    }
                });
                loginDialog.setOnKeyListener((dlg, keyCode, event) -> {
                    if (keyCode == android.view.KeyEvent.KEYCODE_BACK && event.getAction() == android.view.KeyEvent.ACTION_UP && layout.getChildCount() > 1) {
                        android.view.View top = layout.getChildAt(layout.getChildCount() - 1);
                        layout.removeView(top);
                        if (top instanceof WebView) ((WebView) top).destroy();
                        return true;
                    }
                    return false;
                });
                loginDialog.setOnCancelListener(dialog -> {
                    if (!resolved[0]) {
                        resolved[0] = true;
                        clearLoginCookieJar();
                        JSObject ret = new JSObject();
                        ret.put("success", false);
                        ret.put("cancelled", true);
                        call.resolve(ret);
                    }
                });
                loginDialog.setOnDismissListener(dialog -> { try { webView.destroy(); } catch (Exception ignored) {} });
                layout.addView(webView);
                loginDialog.setContentView(layout);
                loginDialog.show();
                cm.removeAllCookies(done -> {
                    cm.flush();
                    webView.loadUrl(authUrl);
                });
            } catch (Exception ex) {
                call.reject("Failed to open login dialog: " + ex.getMessage());
            }
        });
    }

    // Capacitor's CapacitorCookies plugin installs the WebView CookieManager as the default java.net cookie handler,
    // so every native request (CapacitorHttp, which the in-app server's https shim uses) carries the WebView's cookies.
    // A Google sign-in left in the jar made all of the server's anonymous YouTube / YouTube Music calls half signed in
    // (cookies without the SAPISIDHASH header): the official-audio lookup failed, the music video with its intro
    // played and the lyrics ran ahead, and other fixed bugs came back only after signing in. Signed-in calls send
    // the saved account cookie themselves (ytm-auth.js), so the jar is never needed after the login dialog.
    private static void clearLoginCookieJar() {
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.removeAllCookies(done -> cm.flush());
        } catch (Exception ignored) {}
    }

    private boolean unrestricted() {
        PowerManager pm = getContext().getSystemService(PowerManager.class);
        return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    // with the screen off the phone would otherwise sleep (and slow Wi-Fi down) while the next song downloads
    @SuppressWarnings("deprecation")
    private synchronized void holdLocks() {
        handler.removeCallbacks(releaseLater);
        Context app = getContext().getApplicationContext();
        try {
            if (wakeLock == null) {
                wakeLock = app.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Eclipse:playback");
                wakeLock.setReferenceCounted(false);
            }
            wakeLock.acquire(WAKE_LOCK_MS);
        } catch (Exception ignored) {}
        try {
            if (wifiLock == null) {
                wifiLock = ((WifiManager) app.getSystemService(Context.WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "Muriel:playback");
                wifiLock.setReferenceCounted(false);
            }
            if (!wifiLock.isHeld()) wifiLock.acquire();
        } catch (Exception ignored) {}
    }

    private synchronized void releaseLocks() {
        handler.removeCallbacks(releaseLater);
        try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Exception ignored) {}
        try { if (wifiLock != null && wifiLock.isHeld()) wifiLock.release(); } catch (Exception ignored) {}
    }

    private MediaMetadataCompat metadata() {
        MediaMetadataCompat.Builder b = new MediaMetadataCompat.Builder()
                .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
                .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, artist)
                .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, album)
                .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs);
        if (artwork != null) b.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, artwork);
        return b.build();
    }

    // posts the notification; while playing, the service holds it as its foreground notification
    private synchronized void refreshNotification() {
        Context ctx = getContext();
        notification = buildNotification(ctx);
        Intent service = new Intent(ctx, PlaybackService.class).setAction(PlaybackService.ACTION_REFRESH);
        try {
            if (playing) ContextCompat.startForegroundService(ctx, service.putExtra(PlaybackService.EXTRA_FOREGROUND, true));
            else if (PlaybackService.running) ctx.startService(service);
            else ctx.getSystemService(NotificationManager.class).notify(NOTIFICATION_ID, notification);
        } catch (Exception e) {
            // Android 12+ refuses to start a foreground service from the background (say, a headset
            // button while the app is closed); the notification still updates
            try { ctx.getSystemService(NotificationManager.class).notify(NOTIFICATION_ID, notification); } catch (Exception ignored) {}
        }
        scheduleIsland();
        requestTileUpdate(getContext());
        EclipseWidgetProvider.updateAll(getContext(), title, artist, nowPlaying, artwork);
    }

    // tapping a notification opens the app
    private static PendingIntent openApp(Context ctx) {
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        return PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification buildNotification(Context ctx) {
        boolean fresh = tickerIsNew(ticker, lastTickerPosted);
        lastTickerPosted = ticker == null ? "" : ticker;
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_eclipse)
                .setContentTitle(title)
                .setContentText(artist)
                .setLargeIcon(artwork)
                .setContentIntent(openApp(ctx))
                .setDeleteIntent(PlaybackService.intent(ctx, PlaybackService.ACTION_DISMISS, 4))
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOnlyAlertOnce(!fresh)
                .setShowWhen(false)
                .setSilent(true)
                .setOngoing(playing)
                .setTicker(ticker.isEmpty() ? null : ticker)
                // Android 12 and older draw these buttons themselves; newer versions use the session's
                .addAction(android.R.drawable.ic_media_previous, Words.get(ctx, "Previous"), PlaybackService.intent(ctx, PlaybackService.ACTION_PREV, 1))
                .addAction(android.R.drawable.ic_media_rew, "-10s", PlaybackService.intent(ctx, PlaybackService.ACTION_SEEK_BACK_10, 5))
                .addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, Words.get(ctx, playing ? "Pause" : "Play"),
                        PlaybackService.intent(ctx, PlaybackService.ACTION_TOGGLE, 2))
                .addAction(android.R.drawable.ic_media_ff, "+10s", PlaybackService.intent(ctx, PlaybackService.ACTION_SEEK_FWD_10, 6))
                .addAction(android.R.drawable.ic_media_next, Words.get(ctx, "Next"), PlaybackService.intent(ctx, PlaybackService.ACTION_NEXT, 3))
                .setStyle(new androidx.media.app.NotificationCompat.MediaStyle()
                        .setMediaSession(session.getSessionToken())
                        .setShowActionsInCompactView(0, 2, 4));
        return b.build();
    }

    // What the Live Update shows. It's posted again only when this changes, or when it would remove itself too early.
    private static final class Island {
        final String title;
        final String artist;
        final Bitmap art;
        // the title, on islands that show text instead of running the clock
        final String shortText;
        // when the song would have started at normal speed: the clock counts up from it (0: no clock)
        final long clockBase;
        // then it removes itself, in case the app is gone without taking it away
        final long expires;
        final boolean isPlaying;

        Island(String title, String artist, Bitmap art, String shortText, long clockBase, long expires, boolean isPlaying) {
            this.title = title;
            this.artist = artist;
            this.art = art;
            this.shortText = shortText;
            this.clockBase = clockBase;
            this.expires = expires;
            this.isPlaying = isPlaying;
        }

        boolean looksLike(Island o) {
            return o != null && title.equals(o.title) && artist.equals(o.artist) && art == o.art
                    && Objects.equals(shortText, o.shortText) && (clockBase == 0) == (o.clockBase == 0)
                    && Math.abs(clockBase - o.clockBase) < 1500 && isPlaying == o.isPlaying;
        }
    }

    private static boolean islandSupported() {
        return Build.VERSION.SDK_INT >= ("vivo".equals(VENDOR) ? VIVO_MIN_SDK : Build.VERSION_CODES.BAKLAVA);
    }

    private boolean islandOn() {
        if (!islandSupported()) return false;
        return "on".equals(islandMode) || ("auto".equals(islandMode) && "vivo".equals(VENDOR));
    }

    // while a song is loaded (playing, loading, or paused), with the setting on; null otherwise
    private Island islandNow() {
        // the song cleared or setting turned off: one that was swiped away may come back with the next
        if (!islandOn() || title.isEmpty()) {
            islandDismissed = false;
            return null;
        }
        if (islandDismissed) return null;
        long now = System.currentTimeMillis();
        float speed = rate > 0.05f ? rate : 1f;
        long position = positionMs + (nowPlaying ? (long) ((now - positionAt) * speed) : 0);
        // at another speed than 1x the clock would run wrong
        long clockBase = nowPlaying && !ISLAND_SHOWS_TEXT && Math.abs(speed - 1f) < 0.01f ? positionAt - positionMs : 0;
        long left = nowPlaying && durationMs > 0 ? (long) (Math.max(0, durationMs - position) / speed) + 2 * 60_000 : 30 * 60_000;
        return new Island(title, artist, artwork, ISLAND_SHOWS_TEXT ? title : null, clockBase, now + left, nowPlaying);
    }

    private synchronized void scheduleIsland() {
        islandWanted = islandNow();
        handler.removeCallbacks(islandPost);
        handler.postDelayed(islandPost, ISLAND_DELAY_MS);
    }

    // On the main thread. Android 16 promotes a notification to the island / status bar chip only if it asks for it
    // (setRequestPromotedOngoing, with POST_PROMOTED_NOTIFICATIONS in the manifest), is ongoing, has a title, isn't
    // colorized, has no custom layout, isn't a group summary, has no style or one of a few (never the media style)
    // and its channel isn't "minimal". Not posted where it won't be promoted: there it would only be a second
    // playback notification. Older Android versions never get here (islandOn).
    private void postIsland() {
        try {
            Island want = islandWanted;
            NotificationManager nm = getContext().getSystemService(NotificationManager.class);
            boolean vivo = "vivo".equals(VENDOR) && vivoWay < VIVO_LIVE;
            if (want != null && !(notificationsOn() && (vivo || promotedOn()))) want = null;
            if (want == null) {
                if (islandShown != null) cancelIsland(nm);
                islandShown = null;
                return;
            }
            if (want.looksLike(islandShown) && want.expires <= islandShown.expires + 5000) return;
            if (vivo) {
                postVivo(nm, want);
                return;
            }
            ensureIslandChannel(nm);
            nm.notify(ISLAND_ID, buildIsland(getContext(), want));
            islandShown = want;
        } catch (Throwable ignored) {
            // a phone that is missing some of this: no island, everything else goes on
        }
    }

    private void cancelIsland(NotificationManager nm) {
        handler.removeCallbacks(vivoAnswer);
        nm.cancel(ISLAND_ID);
        if ("vivo".equals(VENDOR)) nm.cancel(VivoIsland.TAG, ISLAND_ID);
    }

    private void postVivo(NotificationManager nm, Island s) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(VIVO_CHANNEL, Words.get(ctx, "Now playing in the island"), NotificationManager.IMPORTANCE_HIGH);
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.enableLights(false);
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(channel);
        }
        PendingIntent open = openApp(ctx);
        // an empty text keeps it out of the island
        String who = s.artist == null || s.artist.trim().isEmpty() ? "Eclipse" : s.artist;
        Notification n = new NotificationCompat.Builder(ctx, VIVO_CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_eclipse)
                .setContentTitle(s.title)
                .setContentText(who)
                .setContentIntent(open)
                .setDeleteIntent(PlaybackService.intent(ctx, PlaybackService.ACTION_ISLAND_DISMISSED, 7))
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setLocalOnly(true)
                .setTimeoutAfter(Math.max(60_000, s.expires - System.currentTimeMillis()))
                .addExtras(VivoIsland.extras(vivoWay == VIVO_BUTTONS ? VivoIsland.CARD_BUTTONS : VivoIsland.CARD_BASE,
                        s.title, who, s.art, android.graphics.drawable.Icon.createWithResource(ctx, R.drawable.ic_stat_eclipse),
                        s.isPlaying, ++vivoOrder, open,
                        PlaybackService.intent(ctx, PlaybackService.ACTION_PREV, 1),
                        PlaybackService.intent(ctx, PlaybackService.ACTION_TOGGLE, 2),
                        PlaybackService.intent(ctx, PlaybackService.ACTION_NEXT, 3)))
                .build();
        nm.notify(VivoIsland.TAG, ISLAND_ID, n);
        islandShown = s;
        handler.removeCallbacks(vivoAnswer);
        handler.postDelayed(vivoAnswer, VIVO_ANSWER_MS);
    }

    // On the main thread: did vivo take it? If not, what is left in the shade goes and the next way is tried.
    private void readVivoAnswer() {
        try {
            if (islandShown == null || vivoWay >= VIVO_LIVE) return;
            NotificationManager nm = getContext().getSystemService(NotificationManager.class);
            if (!VivoIsland.refused(nm.getActiveNotifications(), ISLAND_ID)) {
                vivoAccepted = true;
                return;
            }
            cancelIsland(nm);
            if (vivoAccepted) return;
            islandShown = null;
            vivoWay++;
            if (vivoWay >= VIVO_LIVE) {
                rememberRefusal(getContext());
                notifyListeners("islandRefused", new JSObject());
            }
            postIsland();
        } catch (Throwable ignored) {}
    }

    private void ensureIslandChannel(NotificationManager nm) {
        if (islandChannel || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        // default importance (minimal is never promoted), without sound or vibration
        NotificationChannel channel = new NotificationChannel(ISLAND_CHANNEL, Words.get(getContext(), "Now playing in the island"), NotificationManager.IMPORTANCE_DEFAULT);
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.enableLights(false);
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);
        islandChannel = true;
    }

    private Notification buildIsland(Context ctx, Island s) {
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, ISLAND_CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_eclipse)
                .setContentTitle(s.title)
                .setContentText(s.artist)
                .setLargeIcon(s.art)
                .setContentIntent(openApp(ctx))
                .setDeleteIntent(PlaybackService.intent(ctx, PlaybackService.ACTION_ISLAND_DISMISSED, 7))
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                // a watch already gets the playback notification
                .setLocalOnly(true)
                .setRequestPromotedOngoing(true)
                .setTimeoutAfter(Math.max(60_000, s.expires - System.currentTimeMillis()))
                .addAction(android.R.drawable.ic_media_previous, Words.get(ctx, "Previous"), PlaybackService.intent(ctx, PlaybackService.ACTION_PREV, 1))
                .addAction(nowPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, Words.get(ctx, nowPlaying ? "Pause" : "Play"),
                        PlaybackService.intent(ctx, PlaybackService.ACTION_TOGGLE, 2))
                .addAction(android.R.drawable.ic_media_next, Words.get(ctx, "Next"), PlaybackService.intent(ctx, PlaybackService.ACTION_NEXT, 3));
        if (s.shortText != null) b.setShortCriticalText(s.shortText);
        // the chip runs the clock itself; nothing is posted for it each second
        if (s.clockBase > 0) b.setShowWhen(true).setWhen(s.clockBase).setUsesChronometer(true);
        else b.setShowWhen(false);
        return b.build();
    }

    // The Live Update went away: swiped, or its time ran out. Called by PlaybackService, on the main thread.
    void islandDismissed() {
        Island shown = islandShown;
        islandShown = null;
        if (shown != null && System.currentTimeMillis() >= shown.expires - 10_000) {
            // ran out while the music plays on (a song longer than it said): a new one
            scheduleIsland();
            return;
        }
        // swiped away: Android asks apps not to post it again, so it stays away until the music stops
        islandDismissed = true;
        islandWanted = null;
    }

    private static String vendor() {
        return PhoneInfo.vendor(Build.MANUFACTURER, Build.BRAND);
    }

    private void loadArtwork(String url) {
        if (!url.startsWith("https://")) return;
        artLoader.execute(() -> {
            Bitmap bitmap = download(url);
            if (bitmap == null || !url.equals(artworkUrl)) return;
            artwork = bitmap;
            handler.post(() -> IslandOverlay.setArt(artwork));
            session.setMetadata(metadata());
            refreshNotification();
        });
    }

    private static Bitmap download(String url) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            byte[] bytes;
            try (InputStream in = conn.getInputStream()) { bytes = readAll(in); }
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = 1;
            while (Math.max(bounds.outWidth, bounds.outHeight) / (opts.inSampleSize * 2) >= ART_SIZE) opts.inSampleSize *= 2;
            opts.inPreferredConfig = Bitmap.Config.RGB_565;
            Bitmap decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
            if (decoded == null) return null;
            // the cover is handed to the system twice (session + notification); a big one is over the
            // 1 MB limit of such a call, so keep it small
            float k = Math.min(1f, ART_SIZE / (float) Math.max(decoded.getWidth(), decoded.getHeight()));
            if (k >= 1f) return decoded;
            Bitmap scaled = Bitmap.createScaledBitmap(decoded, Math.round(decoded.getWidth() * k), Math.round(decoded.getHeight() * k), true);
            if (scaled != decoded) decoded.recycle();
            return scaled;
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static byte[] readAll(InputStream in) throws java.io.IOException {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) {
            out.write(buf, 0, n);
            if (out.size() > 8 * 1024 * 1024) break;
        }
        return out.toByteArray();
    }

    void shutdown() {
        playing = false;
        releaseLocks();
        Context ctx = getContext();
        if (session != null) session.setActive(false);
        try { ctx.stopService(new Intent(ctx, PlaybackService.class)); } catch (Exception ignored) {}
        try { ctx.getSystemService(NotificationManager.class).cancel(NOTIFICATION_ID); } catch (Exception ignored) {}
        // the Live Update goes too, also one being posted right now
        islandWanted = null;
        handler.removeCallbacks(islandPost);
        handler.post(islandPost);
        try { cancelIsland(ctx.getSystemService(NotificationManager.class)); } catch (Exception ignored) {}
        IslandOverlay.hide(ctx);
    }

    static void requestTileUpdate(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && ctx != null) {
            try {
                android.service.quicksettings.TileService.requestListeningState(
                        ctx, new android.content.ComponentName(ctx, EclipseQuickTileService.class));
            } catch (Exception ignored) {}
        }
    }

    @PluginMethod
    public void getOverlayInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("sdk", Build.VERSION.SDK_INT);
        ret.put("vendor", VENDOR);
        ret.put("hasPermission", IslandOverlay.hasPermission(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        IslandOverlay.requestPermission(getContext());
        handler.removeCallbacks(overlayWatch);
        overlayTries = 120;
        handler.postDelayed(overlayWatch, 1000);
        call.resolve();
    }

    // allowed in the phone's settings, then straight to the home screen: the page is not opened again, so it is told
    private int overlayTries;
    private final Runnable overlayWatch = new Runnable() {
        @Override
        public void run() {
            if (getContext() == null) return;
            if (IslandOverlay.hasPermission(getContext())) notifyListeners("overlayAllowed", new JSObject());
            else if (--overlayTries > 0) handler.postDelayed(this, 1000);
        }
    };

    @PluginMethod
    public void setHighRefreshRate(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        Context ctx = getContext();
        if (ctx != null) {
            ctx.getSharedPreferences("eclipse_display", Context.MODE_PRIVATE)
                    .edit().putBoolean("high_refresh", enabled).apply();
        }
        handler.post(() -> MainActivity.applyHighRefreshRate(getActivity()));
        call.resolve();
    }

    @PluginMethod
    public void setOverlay(PluginCall call) {
        boolean show = Boolean.TRUE.equals(call.getBoolean("show", false));
        String t = call.getString("title", "");
        String a = call.getString("artist", "");
        boolean p = Boolean.TRUE.equals(call.getBoolean("playing", false));
        handler.post(() -> {
            if (show) {
                IslandOverlay.show(getContext(), t, a, p);
            } else {
                IslandOverlay.hide(getContext());
            }
        });
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        shutdown();
        if (session != null) session.release();
        artLoader.shutdownNow();
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }
}
