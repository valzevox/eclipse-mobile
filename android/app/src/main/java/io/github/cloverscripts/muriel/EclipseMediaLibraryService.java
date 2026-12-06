package io.github.cloverscripts.muriel;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.LibraryResult;
import androidx.media3.session.MediaLibraryService;
import androidx.media3.session.MediaSession;

import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;

public class EclipseMediaLibraryService extends MediaLibraryService {
    private MediaLibrarySession session;
    private ExoPlayer player;

    private static MediaItem folder(String id, String title) {
        return new MediaItem.Builder()
                .setMediaId(id)
                .setMediaMetadata(new MediaMetadata.Builder()
                        .setTitle(title)
                        .setIsBrowsable(true)
                        .setIsPlayable(false)
                        .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
                        .build())
                .build();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        player = new ExoPlayer.Builder(this).build();
        session = new MediaLibrarySession.Builder(this, player, new MediaLibrarySession.Callback() {
            @NonNull
            @Override
            public ListenableFuture<LibraryResult<MediaItem>> onGetLibraryRoot(
                    @NonNull MediaLibrarySession s,
                    @NonNull MediaSession.ControllerInfo browser,
                    @Nullable LibraryParams params) {
                return Futures.immediateFuture(LibraryResult.ofItem(folder("root", "Eclipse"), params));
            }

            @NonNull
            @Override
            public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetChildren(
                    @NonNull MediaLibrarySession s,
                    @NonNull MediaSession.ControllerInfo browser,
                    @NonNull String parentId,
                    int page,
                    int pageSize,
                    @Nullable LibraryParams params) {
                if ("root".equals(parentId)) {
                    return Futures.immediateFuture(LibraryResult.ofItemList(
                            ImmutableList.of(
                                    folder("recent", "Recent"),
                                    folder("liked", "Liked"),
                                    folder("playlists", "Playlists"),
                                    folder("wave", "My Wave")
                            ), params));
                }
                return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.of(), params));
            }
        }).build();
    }

    @Nullable
    @Override
    public MediaLibrarySession onGetSession(@NonNull MediaSession.ControllerInfo controllerInfo) {
        return session;
    }

    @Override
    public void onDestroy() {
        if (session != null) { session.release(); session = null; }
        if (player != null) { player.release(); player = null; }
        super.onDestroy();
    }
}
