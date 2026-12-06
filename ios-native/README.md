# Allen Live — Native iOS App (Windows + Sideloadly OR Mac Xcode)

Because Apple blocks Safari / PWAs from running microphone audio or system-wide screen capture in the background, this native iOS companion enables:
- **Background Voice Call**: Allen keeps listening & talking while you use WhatsApp, Instagram, YouTube, etc.
- **Background Vertical Screen Share (`9:16`)**: Broadcasts your iPhone screen across any app to Allen via `/api/ios-screen-frame` (works on a Free Apple ID with **zero paid App Groups**).
- **Foreground Square Camera (`1:1`, Front/Back flip, `0.5x` wide)**: Works while Allen Live is on screen. *(Note: Apple iOS blocks camera capture while hidden in the background on a Free Apple ID.)*

---

## Option A — Windows PC (No Mac needed! GitHub Actions + Sideloadly)

### 1. Publish your Allen Live web server
In AI Studio, click **Share / Deploy** so your backend URL (`https://ais-pre-5dcvlctsoqnh5nwyapwjx6-1006972684222.asia-east1.run.app`) stays online.

### 2. Build `AllenLive.ipa` for free on GitHub
1. Upload/push this project (including `ios-native/` and `.github/workflows/build-ios-ipa.yml`) to a **GitHub** repository (free account).
2. Open your repo on GitHub -> click **Actions** tab -> select **Build AllenLive Unsigned iOS IPA** -> click **Run workflow** -> **Run workflow**.
   *(Optional: paste a different Published App URL in the input box, or leave blank for the default URL.)*
3. Wait ~2-3 minutes until it turns green -> scroll down to **Artifacts** -> download **`AllenLive-unsigned-ipa`** and unzip it to get **`AllenLive.ipa`**.

### 3. Install onto iPhone from Windows using Sideloadly (Free Apple ID)
1. On Windows, install **iTunes** (Apple official non-Microsoft-Store version) and **Sideloadly** (`sideloadly.io`).
2. Plug your iPhone into Windows with a USB cable -> unlock iPhone -> tap **Trust**.
3. Open **Sideloadly**:
   - Drag and drop **`AllenLive.ipa`** into the IPA box.
   - Enter your normal **Free Apple ID** email.
   - Make sure **"Use automatic bundle ID"** is checked (default), and do **NOT** check "Remove PlugIns" (the screen-share extension lives in PlugIns).
   - Click **Start** and enter your Apple ID password + 2FA code if asked.
   *(Note: A Free Apple ID allows up to 3 sideloaded App IDs at once; `AllenLive` + `AllenBroadcastExtension` uses 2 slots.)*
4. On your iPhone: go to **Settings -> General -> VPN & Device Management** -> tap your Apple ID -> **Trust**.
5. Also turn ON **Developer Mode** if iOS asks (**Settings -> Privacy & Security -> Developer Mode** -> restart).
6. Open **Allen Live**:
   - Tap **Start Live** -> allow Mic.
   - Tap the **Broadcast** button next to Camera -> select **Allen Screen Share** -> **Start Broadcast**.
   - Switch to any app — Allen keeps listening, talking, and watching your vertical screen!
   *(Free Apple ID apps expire every 7 days — just re-run Sideloadly once a week to refresh.)*

---

## Option B — Mac with Xcode (Free Apple ID)
1. Install **XcodeGen** (`brew install xcodegen`) and run `xcodegen generate --spec project.yml` inside `ios-native/` (or create the targets manually).
2. In `AllenConfig.swift`, change `relayKey` to any 12+ character secret passphrase.
3. Select your `(Personal Team)` under Signing & Capabilities for both `AllenLive` and `AllenBroadcastExtension`, plug in your iPhone, and press **Play (▶)**.
