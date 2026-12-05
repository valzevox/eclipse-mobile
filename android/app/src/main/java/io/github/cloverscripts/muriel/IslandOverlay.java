package io.github.cloverscripts.muriel;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.text.TextUtils;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Floating camera-cutout pill overlay using Android's public TYPE_APPLICATION_OVERLAY API.
 */
final class IslandOverlay {
    private static View overlayView;
    private static TextView labelView;

    private IslandOverlay() {}

    static boolean hasPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        return Settings.canDrawOverlays(ctx);
    }

    static void requestPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + ctx.getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(intent);
    }

    static boolean hasCutout(Activity act) {
        if (act == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false;
        View decor = act.getWindow() != null ? act.getWindow().getDecorView() : null;
        WindowInsets insets = decor != null ? decor.getRootWindowInsets() : null;
        return insets != null && insets.getDisplayCutout() != null;
    }

    static void show(Context ctx, Activity act, String title, String artist, boolean playing) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P || !hasPermission(ctx)) {
            hide(ctx);
            return;
        }
        String text = (playing ? "\u25B6 " : "\u23F8 ") + (title != null ? title : "");
        if (overlayView != null && labelView != null) {
            labelView.setText(text);
            return;
        }
        WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        if (wm == null) return;

        float dp = ctx.getResources().getDisplayMetrics().density;
        LinearLayout pill = new LinearLayout(ctx);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        int padH = (int) (12 * dp);
        int padV = (int) (5 * dp);
        pill.setPadding(padH, padV, padH, padV);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.BLACK);
        bg.setCornerRadius(20 * dp);
        bg.setStroke((int) (1 * dp), 0x33FFFFFF);
        pill.setBackground(bg);

        TextView tv = new TextView(ctx);
        tv.setTextColor(Color.WHITE);
        tv.setTextSize(12f);
        tv.setSingleLine(true);
        tv.setEllipsize(TextUtils.TruncateAt.END);
        tv.setMaxWidth((int) (180 * dp));
        tv.setText(text);
        pill.addView(tv);

        pill.setOnClickListener(v -> {
            Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                ctx.startActivity(launch);
            }
        });

        int topY = (int) (6 * dp);
        if (act != null && act.getWindow() != null && act.getWindow().getDecorView().getRootWindowInsets() != null) {
            DisplayCutout cutout = act.getWindow().getDecorView().getRootWindowInsets().getDisplayCutout();
            if (cutout != null && !cutout.getBoundingRects().isEmpty()) {
                Rect r = cutout.getBoundingRects().get(0);
                topY = Math.max(0, r.top);
            }
        }

        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        lp.y = topY;

        try {
            wm.addView(pill, lp);
            overlayView = pill;
            labelView = tv;
        } catch (Exception ignored) {
            overlayView = null;
            labelView = null;
        }
    }

    static void hide(Context ctx) {
        if (overlayView == null) return;
        WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        if (wm != null) {
            try { wm.removeViewImmediate(overlayView); } catch (Exception ignored) {}
        }
        overlayView = null;
        labelView = null;
    }
}
