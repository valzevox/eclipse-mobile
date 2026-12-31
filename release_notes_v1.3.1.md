# Eclipse Mobile v1.3.1

**Hotfix** for the update from an older version on Android.

## What went wrong

v1.3.0 is signed with a new key. Android never puts an app over one that was signed with another key, so v1.2.0 and older stopped with "signature mismatch", and "Try again" could not help.

## What is fixed

- When an update cannot go over the installed app, Eclipse now saves your data first, opens the website for the download and then helps you remove the old version. You see each step.
- The saved file holds the playlists, favorites, history and settings of all your profiles. It is in `Download/Eclipse` and stays there when the old app is removed.
- A new install asks at the first start whether you want your data back. Choose the file and everything returns.
- Older versions now open the website with the steps instead of a download that fails.
- The update page shows the whole description of a release.

## If you still have v1.2.0 or older

1. Open Settings, then Storage, and save a backup. Do this once for each profile. These versions cannot save it by themselves.
2. Download `Eclipse.apk`.
3. Uninstall the old Eclipse. If you use the separate vivo edition, uninstall that one.
4. Install the new file, open it and choose "Get my data back".

## If you have v1.3.0

Update as usual. Nothing has to be removed.

## Good to know

- Sign in to your music accounts again after a new install. The saved file does not hold sign-ins, for your safety.
- Songs in `Music/Eclipse` stay on the phone. Songs kept only inside the app are downloaded again.
