# Placement Portal Mobile App (Android & iOS)

Capacitor mobile wrapper for the Placement Portal web platform.

## Folder Structure

- `config/app.config.json` — App ID, version, backend URLs, and platform permissions reference
- `assets/www/` — Fallback loading and offline screens (`index.html`, `error.html`)
- `assets/icons/` — App icon source (`icon.png`)
- `android/` — Native Android Studio / Gradle project
- `ios/` — Native Xcode project
- `capacitor.config.json` — Capacitor runtime config (`server.url` points to your live backend)

## Commands (run inside `mobile/`)

```bash
npm install
npx cap sync
npm run build:android
```

- Android debug APK output: `mobile/android/app/build/outputs/apk/debug/app-debug.apk`
- iOS: Run `npx cap open ios` on macOS with Xcode & CocoaPods installed (`pod install` in `mobile/ios/App`) to archive/run on iPhone or App Store Connect.
