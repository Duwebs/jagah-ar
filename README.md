# Jagah (MVP)

Geo-anchored AR photo pins — AntiGem mini app.

## What it does
- Take a photo and pin it to your current location (auto location, no manual fake placement).
- Open AR view: when you point the phone toward that pinned direction, the photo appears as a floating card in camera view.
- The photo is anchored to the place (world direction), not stuck to the phone screen.
- Pins are stored locally (private). Export/import JSON to share a pin with specific people.

## Important limits
- `navigator.geolocation` is blocked in this platform, so current location uses IP-based approximation + refresh. Accuracy can be coarse.
- AR anchoring is GPS+compass based (not SLAM/ARCore), so outdoor drift of ~5–15m is normal.

## Project
- Mini app id: `com.antigem.jagah`
- Version: `1.0.1`
- Entry: `index.html`

## OTA / Updates
- App has an "Update check" button that opens the GitHub Releases page.
- To publish an update: bump `version`/`version_code` in `manifest.json` and `APP_VERSION` in `app.js`, sign a new `.agapp`, and upload it to GitHub Releases.

## Dev
This is an AntiGem mini app source folder. Open/develop via AntiGem Mini Apps (Developer mode).
