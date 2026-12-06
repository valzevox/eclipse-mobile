package io.github.cloverscripts.muriel;

import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.Window;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // plugins that live in the app itself (not in an npm package) are registered by hand
        registerPlugin(MediaControlsPlugin.class);
        registerPlugin(ExitReportPlugin.class);
        registerPlugin(NativeAudioPlugin.class);
        super.onCreate(savedInstanceState);
        applyHighRefreshRate(this);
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
