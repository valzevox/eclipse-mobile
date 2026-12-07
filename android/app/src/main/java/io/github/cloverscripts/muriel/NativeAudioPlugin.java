package io.github.cloverscripts.muriel;

import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.media.audiofx.PresetReverb;
import android.media.audiofx.Virtualizer;

import androidx.media3.common.MediaItem;
import androidx.media3.exoplayer.ExoPlayer;

import com.getcapacitor.JSArray;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeAudio")
public class NativeAudioPlugin extends Plugin {
    private ExoPlayer player;
    private Equalizer equalizer;
    private BassBoost bassBoost;
    private LoudnessEnhancer loudnessEnhancer;
    private Virtualizer virtualizer;
    private PresetReverb presetReverb;

    private void releaseEffects() {
        try { if (equalizer != null) equalizer.release(); } catch (Exception ignored) {}
        try { if (bassBoost != null) bassBoost.release(); } catch (Exception ignored) {}
        try { if (loudnessEnhancer != null) loudnessEnhancer.release(); } catch (Exception ignored) {}
        try { if (virtualizer != null) virtualizer.release(); } catch (Exception ignored) {}
        try { if (presetReverb != null) presetReverb.release(); } catch (Exception ignored) {}
        equalizer = null;
        bassBoost = null;
        loudnessEnhancer = null;
        virtualizer = null;
        presetReverb = null;
    }

    private void ensureEffects(int sessionId) {
        if (equalizer == null) {
            try { equalizer = new Equalizer(0, sessionId); } catch (Exception ignored) {}
        }
        if (bassBoost == null) {
            try { bassBoost = new BassBoost(0, sessionId); } catch (Exception ignored) {}
        }
        if (loudnessEnhancer == null && sessionId != 0) {
            try { loudnessEnhancer = new LoudnessEnhancer(sessionId); } catch (Exception ignored) {}
        }
        if (virtualizer == null) {
            try { virtualizer = new Virtualizer(0, sessionId); } catch (Exception ignored) {}
        }
        if (presetReverb == null) {
            try { presetReverb = new PresetReverb(0, sessionId); } catch (Exception ignored) {}
        }
    }

    private ExoPlayer ensurePlayer() {
        if (player == null) {
            player = new ExoPlayer.Builder(getContext()).build();
        }
        return player;
    }

    @PluginMethod
    public void playUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url.isEmpty()) {
            call.reject("url required");
            return;
        }
        getActivity().runOnUiThread(() -> {
            ExoPlayer p = ensurePlayer();
            p.setMediaItem(MediaItem.fromUri(url));
            p.prepare();
            p.play();
            JSObject ret = new JSObject();
            ret.put("audioSessionId", p.getAudioSessionId());
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (player != null) player.pause();
            call.resolve();
        });
    }

    @PluginMethod
    public void setVirtualizer(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        int strength = Math.max(0, Math.min(1000, call.getInt("strength", 0)));
        getActivity().runOnUiThread(() -> {
            int sessionId = (player != null) ? player.getAudioSessionId() : 0;
            ensureEffects(sessionId);
            if (virtualizer != null) {
                try {
                    virtualizer.setEnabled(enabled && strength > 0);
                    if (enabled && strength > 0) virtualizer.setStrength((short) strength);
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setReverbPreset(PluginCall call) {
        int preset = Math.max(0, Math.min(6, call.getInt("preset", 0)));
        getActivity().runOnUiThread(() -> {
            int sessionId = (player != null) ? player.getAudioSessionId() : 0;
            ensureEffects(sessionId);
            if (presetReverb != null) {
                try {
                    presetReverb.setEnabled(preset > 0);
                    if (preset > 0) presetReverb.setPreset((short) preset);
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void getAudioSessionId(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject ret = new JSObject();
            ret.put("audioSessionId", player != null ? player.getAudioSessionId() : 0);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void setEq(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        JSArray bands = call.getArray("bands");
        int bass = call.getInt("bassStrength", 0);
        int gainMb = call.getInt("loudnessGainMb", 0);
        getActivity().runOnUiThread(() -> {
            int sessionId = (player != null) ? player.getAudioSessionId() : 0;
            ensureEffects(sessionId);
            if (equalizer != null) {
                try {
                    equalizer.setEnabled(enabled);
                    if (enabled && bands != null) {
                        short num = equalizer.getNumberOfBands();
                        short[] range = equalizer.getBandLevelRange();
                        for (short i = 0; i < num && i < bands.length(); i++) {
                            double db = bands.optDouble(i, 0);
                            short mb = (short) Math.max(range[0], Math.min(range[1], Math.round(db * 100)));
                            equalizer.setBandLevel(i, mb);
                        }
                    }
                } catch (Exception ignored) {}
            }
            if (bassBoost != null) {
                try {
                    bassBoost.setEnabled(enabled && bass > 0);
                    if (enabled && bass > 0) bassBoost.setStrength((short) Math.min(1000, Math.max(0, bass)));
                } catch (Exception ignored) {}
            }
            if (loudnessEnhancer != null) {
                try {
                    loudnessEnhancer.setEnabled(enabled && gainMb != 0);
                    if (enabled && gainMb != 0) loudnessEnhancer.setTargetGain(gainMb);
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setVirtualizer(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        int strength = Math.max(0, Math.min(1000, call.getInt("strength", 0)));
        getActivity().runOnUiThread(() -> {
            int sessionId = (player != null) ? player.getAudioSessionId() : 0;
            ensureEffects(sessionId);
            if (virtualizer != null) {
                try {
                    virtualizer.setEnabled(enabled && strength > 0);
                    if (enabled && strength > 0) virtualizer.setStrength((short) strength);
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setReverbPreset(PluginCall call) {
        int preset = Math.max(0, Math.min(6, call.getInt("preset", 0)));
        getActivity().runOnUiThread(() -> {
            int sessionId = (player != null) ? player.getAudioSessionId() : 0;
            ensureEffects(sessionId);
            if (presetReverb != null) {
                try {
                    presetReverb.setEnabled(preset > 0);
                    if (preset > 0) presetReverb.setPreset((short) preset);
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        releaseEffects();
        if (player != null) {
            player.release();
            player = null;
        }
        super.handleOnDestroy();
    }
}
