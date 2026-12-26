package io.github.cloverscripts.muriel;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.telephony.TelephonyManager;

import java.util.Locale;

/**
 * Whose phone this is and where its SIM card comes from. Nothing here needs a permission: Android gives every app the
 * country of the SIM and of the mobile network (two letters), never the number or the subscriber.
 */
final class PhoneInfo {
    private PhoneInfo() {}

    /** One word for makers that share a system: iQOO is vivo, OnePlus and realme are OPPO's, Redmi and POCO Xiaomi's. */
    static String vendor(String manufacturer, String brand) {
        String who = (manufacturer + " " + brand).toLowerCase(Locale.ROOT);
        if (who.contains("vivo") || who.contains("iqoo")) return "vivo";
        if (who.contains("oppo") || who.contains("oneplus") || who.contains("realme")) return "oplus";
        if (who.contains("xiaomi") || who.contains("redmi") || who.contains("poco")) return "xiaomi";
        if (who.contains("samsung")) return "samsung";
        if (who.contains("honor")) return "honor";
        if (who.contains("huawei")) return "huawei";
        if (who.contains("tecno") || who.contains("infinix") || who.contains("itel") || who.contains("transsion")) return "transsion";
        if (who.contains("meizu")) return "meizu";
        if (who.contains("asus")) return "asus";
        if (who.contains("google")) return "google";
        if (who.contains("motorola") || who.contains("lenovo")) return "motorola";
        if (who.contains("nothing")) return "nothing";
        if (who.contains("sony")) return "sony";
        if (who.contains("nokia") || who.contains("hmd")) return "nokia";
        return "other";
    }

    /** The country the SIM card was sold in ("vn"), "" without one. */
    static String simCountry(Context ctx) {
        try {
            TelephonyManager tm = (TelephonyManager) ctx.getSystemService(Context.TELEPHONY_SERVICE);
            return clean(tm == null ? null : tm.getSimCountryIso());
        } catch (Throwable e) { return ""; }
    }

    /** The country of the mobile network the phone is on now (abroad: not the SIM's), "" without one. */
    static String networkCountry(Context ctx) {
        try {
            TelephonyManager tm = (TelephonyManager) ctx.getSystemService(Context.TELEPHONY_SERVICE);
            return clean(tm == null ? null : tm.getNetworkCountryIso());
        } catch (Throwable e) { return ""; }
    }

    private static String clean(String iso) {
        // two SIMs: "vn,us" on some phones, the first is the main one
        String c = iso == null ? "" : iso.split(",")[0].trim().toLowerCase(Locale.ROOT);
        return c.matches("[a-z]{2}") ? c : "";
    }

    /** The page where a maker lets an app start and stay on by itself; null when the phone has none of its own. */
    static String[][] autostartPages(String vendor) {
        switch (vendor) {
            case "vivo": return new String[][] {
                { "com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity" },
                { "com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager" },
                { "com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity" } };
            case "xiaomi": return new String[][] {
                { "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity" } };
            case "oplus": return new String[][] {
                { "com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity" },
                { "com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity" },
                { "com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity" },
                { "com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity" } };
            case "huawei": return new String[][] {
                { "com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity" },
                { "com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity" } };
            case "honor": return new String[][] {
                { "com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity" },
                { "com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity" } };
            case "transsion": return new String[][] {
                { "com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity" } };
            case "asus": return new String[][] {
                { "com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity" } };
            default: return null;
        }
    }

    /** Opens that page, or Eclipse's own page in the phone's settings when it moved. */
    static boolean openAutostart(Context ctx, String vendor) {
        String[][] pages = autostartPages(vendor);
        if (pages != null) for (String[] p : pages) {
            try {
                ctx.startActivity(new Intent().setComponent(new ComponentName(p[0], p[1])).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return true;
            } catch (Throwable ignored) {
                // not on this version of the phone's system
            }
        }
        try {
            ctx.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.getPackageName()))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return true;
        } catch (Throwable e) { return false; }
    }
}
