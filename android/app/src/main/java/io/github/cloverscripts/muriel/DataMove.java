package io.github.cloverscripts.muriel;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * An update signed with another key cannot go over the installed app: Android wants the old one removed, and that
 * takes its data along. The page writes everything into one file in Download/Eclipse first (it outlives the app),
 * and the new install reads it back through the file picker (features/move-data.js).
 */
final class DataMove {
    private DataMove() {}

    static final String FOLDER = "Eclipse";

    /** Writes the file, reads it back, and only then says where it is. Throws when it is not there in full. */
    static String save(Context ctx, String name, String content) throws Exception {
        if (name == null || !name.matches("[A-Za-z0-9._-]{1,80}\\.json")) throw new IllegalArgumentException("bad file name");
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        if (bytes.length == 0) throw new IllegalArgumentException("nothing to save");
        String shown = Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER + "/" + name;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver cr = ctx.getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER);
            Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new Exception("no file");
            try {
                try (OutputStream out = cr.openOutputStream(uri, "w")) { out.write(bytes); }
                try (InputStream in = cr.openInputStream(uri)) { check(in, bytes); }
            } catch (Exception e) {
                cr.delete(uri, null, null);
                throw e;
            }
            // One file to choose from later: the one THIS install wrote before goes. Never one of an earlier install,
            // which may hold data nobody has brought back yet (these settings go with the app).
            SharedPreferences p = ctx.getSharedPreferences("eclipse_data_move", Context.MODE_PRIVATE);
            String before = p.getString("uri", "");
            p.edit().putString("uri", uri.toString()).commit();
            try { if (!before.isEmpty()) cr.delete(Uri.parse(before), null, null); } catch (Exception ignored) {}
            return shown;
        }
        File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new Exception("no folder");
        File f = new File(dir, name);
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(bytes); out.getFD().sync(); }
        try (InputStream in = new FileInputStream(f)) { check(in, bytes); }
        return shown;
    }

    private static void check(InputStream in, byte[] want) throws Exception {
        ByteArrayOutputStream got = new ByteArrayOutputStream(want.length);
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) != -1) got.write(buf, 0, n);
        if (!Arrays.equals(got.toByteArray(), want)) throw new Exception("the file was not saved in full");
    }

    static final int MAX_BYTES = 30_000_000; // LIMITS.fileBytes in backup-core.js

    static Intent pickIntent() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*"); // some phones do not know .json, and .rfacc has no type
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri(
                "com.android.externalstorage.documents", "primary:" + Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER));
        }
        return i;
    }

    static String read(Context ctx, Uri uri) throws Exception {
        try (InputStream in = ctx.getContentResolver().openInputStream(uri)) {
            ByteArrayOutputStream got = new ByteArrayOutputStream();
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) {
                got.write(buf, 0, n);
                if (got.size() > MAX_BYTES) throw new Exception("too big");
            }
            return Base64.encodeToString(got.toByteArray(), Base64.NO_WRAP);
        }
    }

    /** Android's own "Uninstall this app?" question. Nothing happens until the person says yes there. */
    static void askUninstall(Context ctx) {
        Intent i = new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + ctx.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    }
}
