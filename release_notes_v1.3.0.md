# Eclipse Mobile v1.3.0

## Before you update (Android)
This version is signed with a new key, so Android cannot install it over v1.2.0 or older.

1. Make a backup in Settings, once for each profile you use.
2. Uninstall the old Eclipse. If you use the separate vivo edition, uninstall that one: there is now one app for every phone.
3. Install `Eclipse.apk`, open it and restore your backups.
4. Sign in to your accounts again. Backups do not hold sign-ins.

Songs saved in Music/Eclipse stay on the phone. Find them again in Settings > Storage > Songs from an earlier install. More help: [moving to v1.3.0](https://github.com/valzevox/eclipse-mobile/blob/main/docs/release/universal-apk-migration-v1.3.0.md).

If you already use a Dev Build, v1.3.0 has the same version number, so install it by hand over the one you have.

## New
- **Lunar New Year theme:** lanterns, apricot and peach branches and falling blossoms, from 40 days before Tet to the 15th day of the new year. It takes the place of the Christmas theme and can be switched off.
- **Music videos:** a Song | MV switch, a video page, a small window over other apps, and a choice of quality. The song keeps playing while the video follows it.
- **Songs on your phone:** My files finds the music on your phone and matches it with covers, moving backgrounds and videos. Your own file is what plays. On iPhone, put songs in the Eclipse folder of the Files app.
- **More lyrics:** three more sources, one of them word by word. The translation follows the language of the app.
- **Goes on without a connection:** the next songs are fetched ahead, and playback continues with what is on the phone.
- **Picks up where you left off:** the last song, queue and position come back after the app was closed.
- **Search:** suggestions while you type, recent searches and popular songs.
- **Island on more Android phones:** a small player over other apps.

## Better
- Settings are sorted by topic, and Audio opens as tiles with a page for each part.
- New layouts for the fullscreen player and for the phone held sideways.
- Moving backgrounds are sharper and match the song more often.
- The app opens in the language of your phone or country, and switches completely when you change it.
- Uses less memory, and long lists scroll more smoothly.
- "New" labels go away once you have used the feature.

## Fixed
- Lyrics running ahead of or behind the music on many songs.
- Live, remix or cover versions playing instead of the original.
- Covers that were missing at random.
- Accounts that asked to sign in again after about an hour.
- The end of the queue stopping the music when there is no connection.

## Security
- Signed-in accounts are encrypted with a key kept by the phone.
- Downloaded updates are checked before they are installed.

## Downloads
- **Android 7 or newer:** `Eclipse.apk`
- **iPhone, iOS 16.2 or newer:** `Eclipse.ipa`, not signed; install it with SideStore, AltStore or Sideloadly.

All changes: https://github.com/valzevox/eclipse-mobile/compare/v1.2.0...v1.3.0
