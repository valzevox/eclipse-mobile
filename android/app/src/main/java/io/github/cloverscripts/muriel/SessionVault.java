package io.github.cloverscripts.muriel;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import java.security.SecureRandom;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * The key the signed-in accounts are encrypted with (src/server/ytm-auth.js). It is random, and saved only wrapped by
 * a key of the Android Keystore that never leaves it, so a copy of the app's files alone opens nothing.
 */
final class SessionVault {
    private static final String ALIAS = "eclipse_sessions";
    private static final String PREFS = "eclipse_session_vault";
    private static final String WRAPPED = "wrapped";

    private SessionVault() {}

    /**
     * The saved key, or a new one when there is none or it can never be opened again (the app's data was moved to
     * another phone). Any other failure is thrown: a new key then would lock the saved accounts away for good.
     */
    static synchronized String key(Context ctx) throws Exception {
        try {
            return load(ctx);
        } catch (Exception first) {
            Thread.sleep(150); // the Keystore service is now and then busy right after the phone started
            return load(ctx);
        }
    }

    private static String load(Context ctx) throws Exception {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        String wrapped = prefs.getString(WRAPPED, null);
        SecretKey master = ks.containsAlias(ALIAS) ? (SecretKey) ks.getKey(ALIAS, null) : null;
        if (wrapped != null && master != null) {
            try {
                String[] p = wrapped.split(":");
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE, master, new GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP)));
                return hex(c.doFinal(Base64.decode(p[1], Base64.NO_WRAP)));
            } catch (AEADBadTagException | KeyPermanentlyInvalidatedException gone) {
                master = null; // wrapped by another key: it never opens again
            }
        }
        if (master == null) master = newMaster();
        byte[] key = new byte[32];
        new SecureRandom().nextBytes(key);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, master);
        String out = Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(c.doFinal(key), Base64.NO_WRAP);
        if (!prefs.edit().putString(WRAPPED, out).commit()) throw new Exception("the session key could not be saved");
        return hex(key);
    }

    private static SecretKey newMaster() throws Exception {
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return g.generateKey();
    }

    private static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x & 0xff));
        return s.toString();
    }
}
