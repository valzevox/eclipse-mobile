package io.github.cloverscripts.muriel;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.List;

@CapacitorPlugin(name = "ExitReport")
public class ExitReportPlugin extends Plugin {
    private static final String PREFS = "eclipse_exit_report";
    private static final String KEY_LAST_TS = "last_ts";

    private static String reasonName(int reason) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return "UNKNOWN";
        switch (reason) {
            case ApplicationExitInfo.REASON_EXIT_SELF: return "EXIT_SELF";
            case ApplicationExitInfo.REASON_SIGNALED: return "SIGNALED";
            case ApplicationExitInfo.REASON_LOW_MEMORY: return "LOW_MEMORY";
            case ApplicationExitInfo.REASON_CRASH: return "CRASH";
            case ApplicationExitInfo.REASON_CRASH_NATIVE: return "CRASH_NATIVE";
            case ApplicationExitInfo.REASON_ANR: return "ANR";
            case ApplicationExitInfo.REASON_INITIALIZATION_FAILURE: return "INITIALIZATION_FAILURE";
            case ApplicationExitInfo.REASON_PERMISSION_CHANGE: return "PERMISSION_CHANGE";
            case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE: return "EXCESSIVE_RESOURCE_USAGE";
            case ApplicationExitInfo.REASON_USER_REQUESTED: return "USER_REQUESTED";
            case ApplicationExitInfo.REASON_USER_STOPPED: return "USER_STOPPED";
            case ApplicationExitInfo.REASON_DEPENDENCY_DIED: return "DEPENDENCY_DIED";
            case ApplicationExitInfo.REASON_OTHER: return "OTHER";
            default: return "UNKNOWN_" + reason;
        }
    }

    @PluginMethod
    public void consumeExitReports(PluginCall call) {
        JSArray arr = new JSArray();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Context ctx = getContext();
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            long lastTs = prefs.getLong(KEY_LAST_TS, 0L);
            long maxTs = lastTs;
            if (am != null) {
                List<ApplicationExitInfo> list = am.getHistoricalProcessExitReasons(ctx.getPackageName(), 0, 10);
                for (ApplicationExitInfo info : list) {
                    long ts = info.getTimestamp();
                    if (ts <= lastTs) continue;
                    if (ts > maxTs) maxTs = ts;
                    JSObject item = new JSObject();
                    item.put("timestamp", ts);
                    item.put("reason", reasonName(info.getReason()));
                    item.put("status", info.getStatus());
                    item.put("description", info.getDescription() != null ? info.getDescription() : "");
                    arr.put(item);
                }
                if (maxTs > lastTs) {
                    prefs.edit().putLong(KEY_LAST_TS, maxTs).apply();
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("reports", arr);
        call.resolve(ret);
    }
}
