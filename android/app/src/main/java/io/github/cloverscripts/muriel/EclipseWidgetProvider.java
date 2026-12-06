package io.github.cloverscripts.muriel;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.widget.RemoteViews;

public class EclipseWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        MediaControlsPlugin p = MediaControlsPlugin.instance;
        String t = p != null ? "" : "Eclipse";
        updateIds(context, appWidgetManager, appWidgetIds, t, "", p != null && p.nowPlaying, null);
    }

    static void updateAll(Context ctx, String title, String artist, boolean playing, Bitmap art) {
        if (ctx == null) return;
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        if (mgr == null) return;
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, EclipseWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        updateIds(ctx, mgr, ids, title, artist, playing, art);
    }

    private static void updateIds(Context ctx, AppWidgetManager mgr, int[] ids,
                                  String title, String artist, boolean playing, Bitmap art) {
        Bitmap scaled = null;
        if (art != null && !art.isRecycled()) {
            int max = Math.max(art.getWidth(), art.getHeight());
            if (max > 256) {
                float s = 256f / max;
                scaled = Bitmap.createScaledBitmap(art,
                        Math.max(1, Math.round(art.getWidth() * s)),
                        Math.max(1, Math.round(art.getHeight() * s)), true);
            } else {
                scaled = art;
            }
        }
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent openPi = launch != null
                ? PendingIntent.getActivity(ctx, 10, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                : null;

        for (int id : ids) {
            RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.eclipse_widget);
            rv.setTextViewText(R.id.widget_title, title != null && !title.isEmpty() ? title : "Eclipse");
            rv.setTextViewText(R.id.widget_artist, artist != null ? artist : "");
            rv.setTextViewText(R.id.widget_play, playing ? "\u23F8" : "\u25B6");
            if (scaled != null) rv.setImageViewBitmap(R.id.widget_art, scaled);
            else rv.setImageViewResource(R.id.widget_art, R.drawable.ic_stat_eclipse);
            if (openPi != null) rv.setOnClickPendingIntent(R.id.widget_root, openPi);
            rv.setOnClickPendingIntent(R.id.widget_prev, PlaybackService.intent(ctx, PlaybackService.ACTION_PREV, 1));
            rv.setOnClickPendingIntent(R.id.widget_play, PlaybackService.intent(ctx, PlaybackService.ACTION_TOGGLE, 2));
            rv.setOnClickPendingIntent(R.id.widget_next, PlaybackService.intent(ctx, PlaybackService.ACTION_NEXT, 3));
            mgr.updateAppWidget(id, rv);
        }
    }
}
