package io.github.cloverscripts.muriel;

import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

import androidx.annotation.RequiresApi;

@RequiresApi(api = Build.VERSION_CODES.N)
public class EclipseQuickTileService extends TileService {

    @Override
    public void onStartListening() {
        super.onStartListening();
        Tile tile = getQsTile();
        if (tile == null) return;
        MediaControlsPlugin plugin = MediaControlsPlugin.instance;
        boolean playing = plugin != null && plugin.nowPlaying;
        tile.setState(playing ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        tile.setLabel(Words.get(this, playing ? "Pause" : "Play"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.setSubtitle("Eclipse");
        }
        tile.updateTile();
    }

    @Override
    public void onClick() {
        super.onClick();
        Intent intent = new Intent(this, PlaybackService.class).setAction(PlaybackService.ACTION_TOGGLE);
        try {
            startService(intent);
        } catch (Exception ignored) {}
        onStartListening();
    }
}
