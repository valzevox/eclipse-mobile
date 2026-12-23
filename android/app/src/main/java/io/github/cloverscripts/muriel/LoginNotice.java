package io.github.cloverscripts.muriel;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * What a sign-in window shows while its page is not there: a spinner while it loads and, when it cannot be
 * reached, the reason with "Try again" and "Close". Some internet providers reset every connection to
 * soundcloud.com, which left the window white with nothing to press.
 */
class LoginNotice {
    // some networks drop the connection silently instead of resetting it
    private static final long SLOW_MS = 20000;
    // the page came but draws nothing (its scripts are blocked): give it this long after it loaded
    private static final long EMPTY_MS = 12000;
    private static final String IS_EMPTY_JS = "(function(){var b=document.body;if(!b)return 'empty';"
            + "return (b.innerText||'').trim()||b.querySelector('iframe,input,button')?'ok':'empty'})()";

    private final Handler timer = new Handler(Looper.getMainLooper());
    private final WebView page;
    private final Runnable load;
    private final FrameLayout cover;
    private final ProgressBar spinner;
    private final LinearLayout problem;
    private final Runnable tooSlow = this::unreachable;
    private final Runnable lookIfEmpty = this::checkEmpty;
    private boolean failed = false;
    private boolean closed = false;

    LoginNotice(Activity activity, WebView page, String message, String retry, String close, Runnable load, Runnable onClose) {
        this.page = page;
        this.load = load;
        float dp = activity.getResources().getDisplayMetrics().density;

        cover = new FrameLayout(activity);
        cover.setBackgroundColor(Color.parseColor("#121214"));
        cover.setClickable(true); // touches must not reach the page behind

        spinner = new ProgressBar(activity);
        cover.addView(spinner, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        problem = new LinearLayout(activity);
        problem.setOrientation(LinearLayout.VERTICAL);
        problem.setVisibility(View.GONE); // shown on a failure only: the page is asked for a moment after the window opens
        problem.setGravity(Gravity.CENTER_HORIZONTAL);
        int side = Math.round(28 * dp);
        problem.setPadding(side, 0, side, 0);
        TextView text = new TextView(activity);
        text.setText(message);
        text.setTextColor(Color.WHITE);
        text.setTextSize(16);
        text.setGravity(Gravity.CENTER);
        text.setLineSpacing(0, 1.25f);
        problem.addView(text);
        problem.addView(button(activity, retry, true, dp, v -> open()));
        problem.addView(button(activity, close, false, dp, v -> onClose.run()));
        cover.addView(problem, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
    }

    private static Button button(Activity activity, String label, boolean primary, float dp, View.OnClickListener onClick) {
        Button b = new Button(activity);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setTextSize(15);
        GradientDrawable shape = new GradientDrawable();
        shape.setCornerRadius(24 * dp);
        shape.setColor(primary ? Color.parseColor("#a855f7") : Color.parseColor("#14FFFFFF"));
        b.setBackground(shape);
        b.setStateListAnimator(null);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.round(48 * dp));
        lp.topMargin = Math.round((primary ? 24 : 12) * dp);
        b.setLayoutParams(lp);
        b.setOnClickListener(onClick);
        return b;
    }

    View view() { return cover; }

    /** The page could not be reached the last time it was asked for. */
    boolean isFailed() { return failed; }

    /** Load the sign-in page, first time or again. */
    void open() {
        if (closed) return;
        failed = false;
        stopTimers();
        problem.setVisibility(View.GONE);
        spinner.setVisibility(View.VISIBLE);
        cover.setVisibility(View.VISIBLE);
        timer.postDelayed(tooSlow, SLOW_MS);
        load.run();
    }

    /** Something of the page is on screen. WebView's own error page counts as one too, hence the check. */
    void pageVisible() {
        if (closed || failed) return;
        timer.removeCallbacks(tooSlow);
        cover.setVisibility(View.GONE);
    }

    void pageFinished() {
        if (closed || failed) return;
        timer.removeCallbacks(lookIfEmpty);
        timer.postDelayed(lookIfEmpty, EMPTY_MS);
    }

    void unreachable() {
        if (closed) return;
        failed = true;
        stopTimers();
        page.stopLoading();
        spinner.setVisibility(View.GONE);
        problem.setVisibility(View.VISIBLE);
        cover.setVisibility(View.VISIBLE);
    }

    void close() {
        closed = true;
        stopTimers();
    }

    private void checkEmpty() {
        if (closed || failed) return;
        page.evaluateJavascript(IS_EMPTY_JS, answer -> { if ("\"empty\"".equals(answer)) unreachable(); });
    }

    private void stopTimers() {
        timer.removeCallbacks(tooSlow);
        timer.removeCallbacks(lookIfEmpty);
    }
}
