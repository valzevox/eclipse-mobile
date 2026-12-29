package io.github.cloverscripts.muriel;

import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.provider.MediaStore;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.io.File;
import java.io.FileOutputStream;

/** The songs other apps, the browser or a cable put on this phone, as Android's own media list knows them. */
final class PhoneSongs {
    private PhoneSongs() {}

    // what is a song and what a recording or a ringtone is decided in mobile/phone-songs.js
    static JSArray list(Context ctx) throws Exception {
        String[] cols = {
            MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST, MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.DATE_ADDED, MediaStore.Audio.Media.DATA,
        };
        String where = MediaStore.Audio.Media.IS_RINGTONE + " = 0 AND " + MediaStore.Audio.Media.IS_ALARM + " = 0 AND "
            + MediaStore.Audio.Media.IS_NOTIFICATION + " = 0";
        JSArray out = new JSArray();
        try (Cursor c = ctx.getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, cols, where, null, MediaStore.Audio.Media.DATE_ADDED + " DESC")) {
            if (c == null) throw new IllegalStateException("The phone's music list did not answer");
            while (c.moveToNext() && out.length() < 5000) {
                JSObject o = new JSObject();
                o.put("uri", Uri.withAppendedPath(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, String.valueOf(c.getLong(0))).toString());
                o.put("title", text(c, 1));
                o.put("artist", text(c, 2));
                o.put("album", text(c, 3));
                o.put("duration", c.getLong(4) / 1000.0);
                o.put("name", text(c, 5));
                o.put("size", c.getLong(6));
                o.put("addedAt", c.getLong(7) * 1000);
                o.put("path", text(c, 8));
                out.put(o);
            }
        }
        return out;
    }

    private static String text(Cursor c, int i) {
        String s = c.getString(i);
        return s == null || "<unknown>".equals(s) ? "" : s;
    }

    static String cover(Context ctx, String uri, String id) {
        if (!uri.startsWith("content://media/") || !id.matches("local_[a-f0-9]{12}")) return null;
        File dir = new File(ctx.getFilesDir(), "song-covers");
        File file = new File(dir, id + ".jpg");
        if (file.length() > 0) return file.getAbsolutePath();
        MediaMetadataRetriever tags = new MediaMetadataRetriever();
        try {
            tags.setDataSource(ctx, Uri.parse(uri));
            byte[] pic = tags.getEmbeddedPicture();
            if (pic == null) return null;
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(pic, 0, pic.length, o);
            int side = Math.min(o.outWidth, o.outHeight);
            if (side < 100) return null;
            o.inJustDecodeBounds = false;
            o.inSampleSize = Integer.highestOneBit(Math.max(1, side / 600));
            Bitmap b = BitmapFactory.decodeByteArray(pic, 0, pic.length, o);
            if (b == null || (!dir.isDirectory() && !dir.mkdirs())) return null;
            File tmp = new File(dir, id + ".tmp");
            try (FileOutputStream f = new FileOutputStream(tmp)) { b.compress(Bitmap.CompressFormat.JPEG, 88, f); }
            b.recycle();
            return tmp.renameTo(file) ? file.getAbsolutePath() : null;
        } catch (Throwable e) {
            return null;
        } finally {
            try { tags.release(); } catch (Throwable ignored) {}
        }
    }
}
