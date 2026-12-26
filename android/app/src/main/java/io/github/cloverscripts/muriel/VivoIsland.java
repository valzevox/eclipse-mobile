package io.github.cloverscripts.muriel;

import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.drawable.Icon;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;

import java.util.ArrayList;
import java.util.Arrays;

/**
 * The song in vivo's island (vivo and iQOO, OriginOS 5 and later). The island reads its own "atomic notification"
 * fields from an ordinary notification (dev.vivo.com.cn, document 896); an Android 16 Live Update alone often stays
 * in the shade there. What is known to matter: the tag below, a channel of high importance, a title and a text that
 * aren't empty, and no request for promotion on the same notification.
 *
 * vivo decides who gets in: a phone that refuses rewrites the notification (the tag goes, SUPERX_VALUE = "false") or
 * drops it. {@link #refused} reads that answer, and MediaControlsPlugin then tries the next way. It takes about 10
 * posts in 5 minutes, so nothing is posted for the clock.
 */
final class VivoIsland {
    static final String TAG = "VIVO_SUPERX_TAG";
    static final int CARD_BASE = 4;
    static final int CARD_BUTTONS = 8; // OriginOS 6 and later
    private static final String S = "notification.superx.";
    private static final String I = "island.superx.";
    // how vivo's island list files the entry; it knows none for music, and this one goes up without vivo's approval
    private static final String SCENE = "TIMER";
    // in the shade, on the lock screen and in the status bar
    private static final int DISPLAYS = 0x111;

    private VivoIsland() {}

    static Bundle extras(int card, String title, String artist, Bitmap cover, Icon fallback, boolean playing, int order,
                         PendingIntent open, PendingIntent prev, PendingIntent toggle, PendingIntent next) {
        Icon image = cover != null ? Icon.createWithBitmap(Bitmap.createScaledBitmap(cover, 144, 144, true)) : fallback;
        Icon state = Icon.createWithResource("android", playing ? android.R.drawable.ic_media_play : android.R.drawable.ic_media_pause);

        Bundle b = new Bundle();
        b.putInt(S + "operation", 0);
        b.putInt(S + "template", card);
        b.putBoolean(S + "showNotify", true);
        b.putString(S + "scene", SCENE);
        b.putInt(S + "displays", DISPLAYS);
        b.putInt(S + "changedRecord", order);
        b.putBoolean(S + "sound", false);
        b.putBoolean(S + "dismissWhenKill", true);
        b.putParcelable(S + "clickResp", open);

        Bundle base = new Bundle();
        base.putParcelable(S + "baseInfos.icon", image);
        base.putCharSequence(S + "baseInfos.title", title);
        base.putCharSequence(S + "baseInfos.content", artist);
        if (card == CARD_BUTTONS) {
            base.putInt(S + "baseInfos.subInfo", 0);
        } else {
            // the base card has room for one button
            base.putInt(S + "baseInfos.subInfo", 3);
            base.putParcelable(S + "baseInfos.subImage", Icon.createWithResource("android", playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play));
            base.putParcelable(S + "baseInfos.subInfoClickResp", toggle);
        }
        b.putBundle(S + "baseInfos", base);

        Bundle infos = new Bundle();
        if (card == CARD_BUTTONS) {
            infos.putInt(S + "infos.btnType", 1);
            infos.putStringArrayList(S + "infos.btnTextList", new ArrayList<>(Arrays.asList("", "", "")));
            infos.putParcelableArrayList(S + "infos.btnIconList", new ArrayList<>(Arrays.asList(
                    Icon.createWithResource("android", android.R.drawable.ic_media_previous),
                    Icon.createWithResource("android", playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play),
                    Icon.createWithResource("android", android.R.drawable.ic_media_next))));
            infos.putIntegerArrayList(S + "infos.btnTextColorList", new ArrayList<>(Arrays.asList(0xFFFFFFFF, 0xFFFFFFFF, 0xFFFFFFFF)));
            infos.putIntegerArrayList(S + "infos.btnColorList", new ArrayList<>(Arrays.asList(0xFF262626, 0xFF262626, 0xFF262626)));
            infos.putParcelableArrayList(S + "infos.btnClickRespList", new ArrayList<>(Arrays.asList(prev, toggle, next)));
        } else {
            infos.putString(S + "infos.describe", title);
            infos.putString(S + "infos.coreInfo", artist);
            infos.putParcelable(S + "infos.image", image);
            infos.putParcelable(S + "infos.imageClickResp", open);
        }
        b.putBundle(S + "infos", infos);

        Bundle small = new Bundle();
        small.putParcelable(S + "shortInfos.image", image);
        small.putParcelable(S + "shortInfos.OriginBImage", image);
        small.putParcelable(S + "shortInfos.imageClickResp", open);
        small.putString(S + "shortInfos.describeShort", title);
        small.putString(S + "shortInfos.coreInfoShort", artist);
        b.putBundle(S + "shortInfos", small);

        // phones whose status bar has no island show this instead
        Bundle capsule = new Bundle();
        capsule.putInt(S + "capsule.state", 1);
        capsule.putParcelable(S + "capsule.icon", image);
        capsule.putString(S + "capsule.content", title);
        capsule.putParcelable(S + "capsule.clickResp", open);
        b.putBundle(S + "capsule", capsule);

        // cover on the left of the camera; on the right moving bars, or the pause sign
        Bundle island = new Bundle();
        island.putInt(I + "leftTemplate", 1);
        island.putInt(I + "rightTemplate", playing ? 1 : 4);
        island.putInt(I + "islandClick", 0);
        island.putBoolean(I + "showBarWhenCard", false);
        island.putParcelable(I + "clickResp", open);
        Bundle left = new Bundle();
        left.putParcelable(I + "leftInfo.icon", image);
        left.putString(I + "leftInfo.content", "");
        island.putBundle(I + "leftInfo", left);
        Bundle right = new Bundle();
        if (playing) {
            right.putInt(I + "rightInfo.waveState", 1);
            right.putStringArrayList(I + "rightInfo.waveColor", new ArrayList<>(Arrays.asList("#A855F7", "#EC4899")));
        } else {
            right.putParcelable(I + "rightInfo.icon", state);
            right.putParcelable(I + "rightInfo.clickResp", toggle);
        }
        island.putBundle(I + "rightInfo", right);
        b.putBundle(S + "island", island);
        return b;
    }

    /** True once the phone has said no to the notification: rewritten, or gone without us taking it down. */
    static boolean refused(StatusBarNotification[] active, int id) {
        for (StatusBarNotification sbn : active) {
            if (sbn.getId() != id) continue;
            Notification n = sbn.getNotification();
            Object verdict = n.extras != null ? n.extras.get("SUPERX_VALUE") : null;
            return "false".equals(String.valueOf(verdict)) || !TAG.equals(sbn.getTag());
        }
        return true;
    }
}
