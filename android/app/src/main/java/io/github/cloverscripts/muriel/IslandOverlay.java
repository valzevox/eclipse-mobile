package io.github.cloverscripts.muriel;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.view.Display;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Eclipse's own island: a small window over other apps (public TYPE_APPLICATION_OVERLAY API), so it works on every
 * phone whose user allows it, whatever the maker does with notifications. A pill around the camera (or under the
 * status bar when the camera isn't in the middle); a new song or a tap opens it into a card with the buttons for a
 * few seconds. Everything here runs on the main thread. When it is shown is decided by mobile/overlay-policy.js.
 */
final class IslandOverlay {
    static final long CARD_MS = 4500;
    // paused this long, it goes (the page may be asleep by then)
    static final long PAUSED_MS = 60_000;

    private static final Handler handler = new Handler(Looper.getMainLooper());
    private static final Runnable closeCard = () -> setOpen(false);
    private static Root root;
    private static Bitmap art;

    private IslandOverlay() {}

    static boolean hasPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        return Settings.canDrawOverlays(ctx);
    }

    static void requestPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + ctx.getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(intent);
        } catch (Exception e) {
            // some phones only have the list of all apps, not one app's page
            try { ctx.startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {}
        }
    }

    static void show(Context ctx, String title, String artist, boolean playing) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !hasPermission(ctx)) {
            hide(ctx);
            return;
        }
        // counted from the pause, however often the page writes in between
        if (playing) handler.removeCallbacks(hideLater);
        else if (root == null || root.playing) {
            handler.removeCallbacks(hideLater);
            handler.postDelayed(hideLater, PAUSED_MS);
        }
        if (root != null) {
            boolean newSong = !root.titleView.getText().toString().equals(title);
            root.fill(title, artist, playing);
            if (newSong) setOpen(true);
            return;
        }
        WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        if (wm == null) return;
        Root r = new Root(ctx.getApplicationContext(), wm);
        r.fill(title, artist, playing);
        r.setArt(art);
        try {
            wm.addView(r, r.params);
            root = r;
        } catch (Exception ignored) {
            // the permission was taken away a moment ago, or the phone refuses the window
        }
    }

    private static final Runnable hideLater = () -> hide(null);

    static void hide(Context ignoredContext) {
        handler.removeCallbacks(hideLater);
        handler.removeCallbacks(closeCard);
        Root r = root;
        root = null;
        if (r == null) return;
        try { r.wm.removeViewImmediate(r); } catch (Exception ignored) {}
    }

    // the cover arrives after the song's name
    static void setArt(Bitmap cover) {
        art = cover;
        if (root != null) root.setArt(cover);
    }

    private static void setOpen(boolean open) {
        handler.removeCallbacks(closeCard);
        if (root == null) return;
        root.setOpen(open);
        if (open) handler.postDelayed(closeCard, CARD_MS);
    }

    /** Where the camera is: its middle and size in pixels, when it sits in the middle of the top edge; else null. */
    static Rect middleCamera(Rect hole, int screenWidth) {
        if (hole == null || hole.isEmpty() || screenWidth <= 0) return null;
        if (Math.abs(hole.centerX() - screenWidth / 2) > screenWidth / 12 || hole.width() > screenWidth / 2) return null;
        // many phones report everything from the screen's edge down to the hole
        int top = hole.height() > hole.width() ? hole.bottom - hole.width() : hole.top;
        return new Rect(hole.left, top, hole.right, hole.bottom);
    }

    @SuppressLint("ViewConstructor")
    private static final class Root extends FrameLayout {
        final WindowManager wm;
        final WindowManager.LayoutParams params;
        final float dp;
        final FrameLayout pill;
        final LinearLayout pillRow;
        final View handle;
        final LinearLayout card;
        final TextView titleView;
        final TextView artistView;
        final TextView pillTitle;
        final View pillGap;
        final ImageView pillArt;
        final ImageView cardArt;
        final ImageView pillState;
        final ImageView toggle;
        boolean open;
        boolean playing;

        Root(Context ctx, WindowManager wm) {
            super(ctx);
            this.wm = wm;
            dp = getResources().getDisplayMetrics().density;

            pill = new FrameLayout(ctx);
            pill.setBackground(black(20));
            pillRow = row(ctx);
            pillRow.setPadding(px(6), 0, px(8), 0);
            pillArt = cover(ctx, 22, 11);
            pillRow.addView(pillArt);
            pillGap = new View(ctx);
            pillRow.addView(pillGap, new LinearLayout.LayoutParams(px(8), 1));
            pillTitle = text(ctx, 12, Color.WHITE);
            pillTitle.setMaxWidth(px(150));
            pillRow.addView(pillTitle);
            pillState = icon(ctx, 20, 0);
            pillRow.addView(pillState);
            pill.addView(pillRow, new LayoutParams(LayoutParams.WRAP_CONTENT, px(32), Gravity.TOP));
            handle = new View(ctx);
            GradientDrawable line = new GradientDrawable();
            line.setColor(0x80FFFFFF);
            line.setCornerRadius(2 * dp);
            handle.setBackground(line);
            LayoutParams at = new LayoutParams(px(28), px(3), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
            at.bottomMargin = px(4);
            pill.addView(handle, at);
            pill.setOnClickListener(v -> IslandOverlay.setOpen(true));

            card = row(ctx);
            card.setBackground(black(28));
            card.setPadding(px(10), px(10), px(6), px(10));
            cardArt = cover(ctx, 48, 12);
            card.addView(cardArt);
            LinearLayout words = new LinearLayout(ctx);
            words.setOrientation(LinearLayout.VERTICAL);
            words.setPadding(px(10), 0, px(4), 0);
            titleView = text(ctx, 14, Color.WHITE);
            artistView = text(ctx, 12, 0xB3FFFFFF);
            words.addView(titleView);
            words.addView(artistView);
            card.addView(words, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
            card.addView(button(ctx, android.R.drawable.ic_media_previous, Words.get(ctx, "Previous"), PlaybackService.ACTION_PREV, 1));
            toggle = button(ctx, android.R.drawable.ic_media_pause, Words.get(ctx, "Play or pause"), PlaybackService.ACTION_TOGGLE, 2);
            card.addView(toggle);
            card.addView(button(ctx, android.R.drawable.ic_media_next, Words.get(ctx, "Next"), PlaybackService.ACTION_NEXT, 3));
            card.setOnClickListener(v -> openApp());
            card.setVisibility(GONE);

            addView(pill, new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL));
            addView(card, new LayoutParams(px(340), LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL));

            params = new WindowManager.LayoutParams(
                    WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                    WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                            | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                            | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                    PixelFormat.TRANSLUCENT);
            params.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            place();
        }

        int px(float v) { return Math.round(v * dp); }

        LinearLayout row(Context ctx) {
            LinearLayout l = new LinearLayout(ctx);
            l.setOrientation(LinearLayout.HORIZONTAL);
            l.setGravity(Gravity.CENTER_VERTICAL);
            return l;
        }

        GradientDrawable black(int radius) {
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(Color.BLACK);
            bg.setCornerRadius(radius * dp);
            bg.setStroke(Math.max(1, px(1)), 0x33FFFFFF);
            return bg;
        }

        TextView text(Context ctx, int sp, int color) {
            TextView t = new TextView(ctx);
            t.setTextColor(color);
            t.setTextSize(sp);
            t.setSingleLine(true);
            t.setEllipsize(TextUtils.TruncateAt.END);
            return t;
        }

        ImageView icon(Context ctx, int size, int padding) {
            ImageView i = new ImageView(ctx);
            i.setColorFilter(Color.WHITE);
            i.setPadding(px(padding), px(padding), px(padding), px(padding));
            i.setLayoutParams(new LinearLayout.LayoutParams(px(size), px(size)));
            return i;
        }

        ImageView cover(Context ctx, int size, int radius) {
            ImageView i = new ImageView(ctx);
            i.setScaleType(ImageView.ScaleType.CENTER_CROP);
            i.setLayoutParams(new LinearLayout.LayoutParams(px(size), px(size)));
            i.setClipToOutline(true);
            i.setOutlineProvider(new ViewOutlineProvider() {
                @Override public void getOutline(View v, Outline o) { o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), radius * dp); }
            });
            return i;
        }

        ImageView button(Context ctx, int res, String name, String action, int code) {
            ImageView i = icon(ctx, 44, 9);
            i.setImageResource(res);
            i.setContentDescription(name);
            i.setOnClickListener(v -> {
                try { PlaybackService.intent(getContext(), action, code).send(); } catch (Exception ignored) {}
                // stay open while the buttons are in use
                IslandOverlay.setOpen(true);
            });
            return i;
        }

        void openApp() {
            IslandOverlay.setOpen(false);
            Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(getContext().getPackageName());
            if (launch == null) return;
            try { getContext().startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)); } catch (Exception ignored) {}
        }

        void fill(String title, String artist, boolean playing) {
            this.playing = playing;
            titleView.setText(title);
            pillTitle.setText(title);
            artistView.setText(artist);
            artistView.setVisibility(artist == null || artist.isEmpty() ? GONE : VISIBLE);
            pill.setContentDescription(title);
            // the pill says what is going on, the button what a tap does
            pillState.setImageResource(playing ? android.R.drawable.ic_media_play : android.R.drawable.ic_media_pause);
            toggle.setImageResource(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play);
        }

        void setArt(Bitmap cover) {
            for (ImageView v : new ImageView[] { pillArt, cardArt }) {
                if (cover != null) v.setImageBitmap(cover); else v.setImageResource(R.drawable.ic_stat_eclipse);
            }
        }

        void setOpen(boolean open) {
            if (this.open == open) return;
            this.open = open;
            place();
            try { wm.updateViewLayout(this, params); } catch (Exception ignored) {}
            View now = open ? card : pill;
            now.setScaleX(open ? 0.7f : 1.15f);
            now.setScaleY(open ? 0.7f : 1.15f);
            now.setAlpha(0.4f);
            now.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(200).start();
        }

        int statusBar() {
            // the real one: it grows with the camera, which the system's own number below doesn't always say
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                try {
                    int top = wm.getMaximumWindowMetrics().getWindowInsets().getInsetsIgnoringVisibility(WindowInsets.Type.statusBars()).top;
                    if (top > 0) return top;
                } catch (Throwable ignored) {}
            }
            @SuppressLint({ "InternalInsetResource", "DiscouragedApi" })
            int id = getResources().getIdentifier("status_bar_height", "dimen", "android");
            return id > 0 ? getResources().getDimensionPixelSize(id) : px(24);
        }

        // the camera in the middle of the top edge, or null
        Rect camera() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null;
            try {
                Display d = wm.getDefaultDisplay();
                DisplayCutout c = d.getCutout();
                if (c == null) return null;
                android.graphics.Point size = new android.graphics.Point();
                d.getRealSize(size);
                return middleCamera(c.getBoundingRectTop(), size.x);
            } catch (Throwable e) {
                return null;
            }
        }

        void replace() {
            place();
            try { wm.updateViewLayout(this, params); } catch (Exception ignored) {}
        }

        void place() {
            // sideways it would sit on a film or a game; the empty window stays, to hear when the phone turns back
            // (only the configuration says so: to a window like this the display itself still looks upright)
            boolean sideways = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
            pill.setVisibility(sideways || open ? GONE : VISIBLE);
            card.setVisibility(!sideways && open ? VISIBLE : GONE);
            Rect cam = camera();
            int below = Math.max(statusBar(), cam == null ? 0 : cam.bottom) + px(4);
            if (open) {
                params.y = below;
                return;
            }
            pillTitle.setVisibility(cam == null ? VISIBLE : GONE);
            pillGap.getLayoutParams().width = cam == null ? px(8) : cam.width() + px(16);
            pillGap.requestLayout();
            handle.setVisibility(cam == null ? GONE : VISIBLE);
            int row = px(32);
            int height = row;
            params.y = below;
            if (cam != null) {
                row = Math.max(row, cam.height() + px(6));
                params.y = Math.max(0, cam.centerY() - row / 2);
                // the status bar takes every touch on itself, so the pill ends a finger's edge below it
                height = Math.max(row + px(10), statusBar() + px(14) - params.y);
            }
            pillRow.getLayoutParams().height = row;
            pillRow.requestLayout();
            pill.setMinimumHeight(height);
        }

        @Override
        protected void onConfigurationChanged(Configuration c) {
            super.onConfigurationChanged(c);
            replace();
        }
    }
}
