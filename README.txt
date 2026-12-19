GORILLA WAR VR! - Android Studio project

BUILD THE APK
 1. Install Android Studio (free): developer.android.com/studio
 2. File > Open... and pick this GorillaWarVR folder. Say yes if it asks to install SDK parts or trust the project.
    The first sync downloads tools and takes a few minutes.
 3. Build > Build Bundle(s) / APK(s) > Build APK(s).
 4. Click "locate" in the pop-up. The file is app/build/outputs/apk/debug/app-debug.apk
    (already signed with Android's debug key, so it installs as-is).

INSTALL
 - Phone: copy the .apk over and open it.
 - Quest: turn on Developer Mode, then SideQuest, or:  adb install app-debug.apk

UPDATE THE GAME
 The game lives in app/src/main/assets/www/. Replace those files and build again.

NOTE: index.html loads three.js from cdnjs.cloudflare.com, so the headset needs internet.
