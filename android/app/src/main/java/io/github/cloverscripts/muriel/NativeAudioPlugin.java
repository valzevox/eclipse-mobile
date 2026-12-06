package io.github.cloverscripts.muriel;

import androidx.media3.common.MediaItem;
import androidx.media3.exoplayer.ExoPlayer;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeAudio")
public class NativeAudioPlugin extends Plugin {
    private ExoPlayer player;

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
    public void getAudioSessionId(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject ret = new JSObject();
            ret.put("audioSessionId", player != null ? player.getAudioSessionId() : 0);
            call.resolve(ret);
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (player != null) {
            player.release();
            player = null;
        }
        super.handleOnDestroy();
    }
}
