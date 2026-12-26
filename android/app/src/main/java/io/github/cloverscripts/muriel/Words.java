package io.github.cloverscripts.muriel;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.util.Iterator;

/**
 * Eclipse's own words outside the page (notification buttons, their channels, the island, the quick-settings tile) in
 * the language picked in the app. The page translates them (mobile/native-words.js) and hands them over; kept, so
 * they are right before the page is up. English until then.
 */
final class Words {
    private Words() {}
    private static final String FILE = "eclipse_words";

    static String get(Context ctx, String english) {
        try { return ctx.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(english, english); } catch (Throwable e) { return english; }
    }

    /** Takes English -> translation; false when nothing changed. */
    static boolean set(Context ctx, JSONObject words) {
        SharedPreferences prefs = ctx.getSharedPreferences(FILE, Context.MODE_PRIVATE);
        SharedPreferences.Editor edit = prefs.edit();
        boolean changed = false;
        for (Iterator<String> it = words.keys(); it.hasNext();) {
            String k = it.next();
            String v = words.optString(k, "").trim();
            if (v.isEmpty() || v.length() > 200 || v.equals(prefs.getString(k, k))) continue;
            edit.putString(k, v);
            changed = true;
        }
        if (changed) edit.apply();
        return changed;
    }
}
