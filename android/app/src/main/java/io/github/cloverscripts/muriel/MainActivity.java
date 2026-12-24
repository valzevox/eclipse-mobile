package io.github.cloverscripts.muriel;

import android.content.SharedPreferences;
import android.app.PictureInPictureParams;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.util.Rational;
import android.view.Display;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // plugins that live in the app itself (not in an npm package) are registered by hand
        registerPlugin(MediaControlsPlugin.class);
        registerPlugin(ExitReportPlugin.class);
        super.onCreate(savedInstanceState);
        applyHighRefreshRate(this);
        // When the WebView's renderer dies (Android takes its memory back, or it crashes) and nobody answers
        // onRenderProcessGone, Android kills the whole app (SIGTRAP). Drop the dead WebView and build the
        // screen again instead; the page restores the queue and position it saved itself.
        if (bridge != null) bridge.addWebViewListener(new WebViewListener() {
            @Override
            @android.annotation.TargetApi(Build.VERSION_CODES.O) // only ever called from Android 8
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                ViewParent parent = view.getParent();
                if (parent instanceof ViewGroup) ((ViewGroup) parent).removeView(view);
                view.destroy();
                if (!isFinishing() && !isDestroyed()) recreate();
                return true;
            }
        });
    }

    // ---------- the music video in a small window outside the app ----------
    private boolean videoPip = false;

    void setVideoPip(boolean on) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || on == videoPip) return;
        if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) return;
        videoPip = on;
        // from Android 12 the system shrinks the app by itself, also with the swipe home
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try { setPictureInPictureParams(pipParams(on)); } catch (Exception ignored) { }
        }
    }

    @android.annotation.TargetApi(Build.VERSION_CODES.O)
    private PictureInPictureParams pipParams(boolean on) {
        PictureInPictureParams.Builder b = new PictureInPictureParams.Builder().setAspectRatio(new Rational(16, 9));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) b.setAutoEnterEnabled(on).setSeamlessResizeEnabled(true);
        return b.build();
    }

    @Override
    public void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (!videoPip || Build.VERSION.SDK_INT < Build.VERSION_CODES.O || Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) return;
        try { enterPictureInPictureMode(pipParams(true)); } catch (Exception ignored) { } // switched off for Eclipse in Settings
    }

    @Override
    public void onPictureInPictureModeChanged(boolean small, Configuration config) {
        super.onPictureInPictureModeChanged(small, config);
        if (bridge != null) bridge.eval("window.EclipseVideo && window.EclipseVideo.pip && window.EclipseVideo.pip(" + small + ")", null);
    }

    static void applyHighRefreshRate(android.app.Activity act) {
        if (act == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        SharedPreferences prefs = act.getSharedPreferences("eclipse_display", MODE_PRIVATE);
        boolean enabled = prefs.getBoolean("high_refresh", true);
        Window w = act.getWindow();
        if (w == null) return;
        WindowManager.LayoutParams lp = w.getAttributes();
        if (!enabled) {
            lp.preferredDisplayModeId = 0;
            w.setAttributes(lp);
            return;
        }
        Display display = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? act.getDisplay()
                : act.getWindowManager().getDefaultDisplay();
        if (display == null) return;
        Display.Mode cur = display.getMode();
        Display.Mode best = cur;
        for (Display.Mode m : display.getSupportedModes()) {
            if (m.getPhysicalWidth() == cur.getPhysicalWidth()
                    && m.getPhysicalHeight() == cur.getPhysicalHeight()
                    && m.getRefreshRate() > best.getRefreshRate()) {
                best = m;
            }
        }
        if (best.getModeId() != lp.preferredDisplayModeId) {
            lp.preferredDisplayModeId = best.getModeId();
            w.setAttributes(lp);
        }
    }
}
