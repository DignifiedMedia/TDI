# Dignified Media Client

Android-first Expo app. Phase 1 navigation: Home, Gallery, Chat, Profile, and the floating Book action (hidden in Chat and full-screen photo viewer). Client work is private by default. Payment status is accepted only after server-side Paystack verification.

## Android runtime and updates

- Keep `react-native-safe-area-context` and `react-native-screens` installed directly in this app; wrap the root navigation in `SafeAreaProvider`. Keep `react-native-screens` on the Expo SDK 52 compatible 4.4.x line. Native module changes require a new APK.
- The Settings screen checks GitHub Releases for the asset `Dignified-Media-Android.apk` and installs compatible newer APKs through Android's package installer.
- Publish a Dignified Media APK with the `Dignified Media Android APK` workflow. Use a tag such as `dignified-v1.0.2`; the APK asset name must remain `Dignified-Media-Android.apk`.
- On first installation, Android may require the user to allow Dignified Media to install unknown apps. The app opens its settings page to let the user grant that permission.
- Compatible Expo OTA updates remain supported as a fallback. JavaScript-only OTA updates do not replace native modules; native dependency or permission changes require a new APK.
