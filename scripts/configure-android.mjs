import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'android');

if (!fs.existsSync(androidDir)) {
  console.error('android/ directory not found. Run "npx cap add android" first.');
  process.exit(1);
}

const rawVersion = (process.env.APP_VERSION || '1.0.0').trim().replace(/^v/i, '');
const semverMatch = rawVersion.match(/^(\d+)\.(\d+)\.(\d+)/);
const appVersion = semverMatch
  ? `${semverMatch[1]}.${semverMatch[2]}.${semverMatch[3]}`
  : '1.0.0';

const computedVersionCode = semverMatch
  ? Number(semverMatch[1]) * 10000 +
    Number(semverMatch[2]) * 100 +
    Number(semverMatch[3])
  : 1;

const runNumber = Number.parseInt(process.env.GITHUB_RUN_NUMBER || '', 10);
const versionCode = Number.parseInt(process.env.APP_VERSION_CODE || '', 10) ||
  Math.max(computedVersionCode, Number.isFinite(runNumber) ? runNumber : 1);

const serverUrl = (process.env.CAPACITOR_SERVER_URL || '').trim();
const allowCleartext = serverUrl.startsWith('http://');

// 1. Update app/build.gradle with versionCode, versionName, and optional release signing
const appGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${appVersion}"`);

  const hasKeystoreEnv =
    Boolean(process.env.ANDROID_KEYSTORE_PATH) &&
    Boolean(process.env.ANDROID_KEYSTORE_PASSWORD) &&
    Boolean(process.env.ANDROID_KEY_ALIAS) &&
    Boolean(process.env.ANDROID_KEY_PASSWORD);

  if (hasKeystoreEnv && !gradle.includes('signingConfigs')) {
    const signingBlock = `    signingConfigs {
        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
    buildTypes {`;
    gradle = gradle.replace(/    buildTypes \{/, signingBlock);
    gradle = gradle.replace(
      /(release\s*\{[^}]*?)(minifyEnabled\s+\w+)/,
      '$1signingConfig signingConfigs.release\n            minifyEnabled false',
    );
  }

  fs.writeFileSync(appGradlePath, gradle, 'utf8');
  console.log(`Updated android/app/build.gradle -> v${appVersion} (code ${versionCode})`);
}

// 2. Ensure AndroidManifest.xml sets usesCleartextTraffic and dark app defaults
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  if (manifest.includes('android:usesCleartextTraffic=')) {
    manifest = manifest.replace(
      /android:usesCleartextTraffic="[^"]*"/,
      `android:usesCleartextTraffic="${allowCleartext ? 'true' : 'false'}"`,
    );
  } else {
    manifest = manifest.replace(
      '<application',
      `<application\n        android:usesCleartextTraffic="${allowCleartext ? 'true' : 'false'}"`,
    );
  }
  // Add POST_NOTIFICATIONS permission required on Android 13+
  if (!manifest.includes('android.permission.POST_NOTIFICATIONS')) {
    manifest = manifest.replace(
      '<application',
      `    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n\n    <application`,
    );
  }

  // Add default FCM notification channel & brand color metadata
  if (!manifest.includes('com.google.firebase.messaging.default_notification_channel_id')) {
    manifest = manifest.replace(
      '</application>',
      `        <meta-data
            android:name="com.google.firebase.messaging.default_notification_channel_id"
            android:value="goal-alerts" />
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_color"
            android:resource="@color/colorAccent" />
    </application>`,
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log(`Updated AndroidManifest.xml (cleartext=${allowCleartext}, POST_NOTIFICATIONS, FCM channel)`);
}

// 2b. Optional google-services.json injection for native FCM builds
const googleServicesDest = path.join(androidDir, 'app', 'google-services.json');
const googleServicesB64 = (process.env.GOOGLE_SERVICES_JSON_BASE64 || '').trim();
const googleServicesRoot = path.join(root, 'google-services.json');

if (googleServicesB64) {
  try {
    const decoded = Buffer.from(googleServicesB64, 'base64').toString('utf8');
    JSON.parse(decoded);
    fs.writeFileSync(googleServicesDest, decoded, 'utf8');
    console.log('Wrote android/app/google-services.json from GOOGLE_SERVICES_JSON_BASE64 secret.');
  } catch (err) {
    console.warn('Warning: GOOGLE_SERVICES_JSON_BASE64 could not be decoded as valid JSON:', err?.message);
  }
} else if (fs.existsSync(googleServicesRoot) && !fs.existsSync(googleServicesDest)) {
  fs.copyFileSync(googleServicesRoot, googleServicesDest);
  console.log('Copied google-services.json into android/app/google-services.json.');
}

// Apply Google Services Gradle plugin automatically only when google-services.json exists
if (fs.existsSync(googleServicesDest) && fs.existsSync(appGradlePath)) {
  let appGradle = fs.readFileSync(appGradlePath, 'utf8');
  if (!appGradle.includes('com.google.gms.google-services')) {
    appGradle += `\napply plugin: 'com.google.gms.google-services'\n`;
    fs.writeFileSync(appGradlePath, appGradle, 'utf8');
    console.log('Enabled com.google.gms.google-services plugin for native FCM.');
  }
}

// 3. Apply black-and-gold colors and dark launch window styling
const valuesDir = path.join(androidDir, 'app', 'src', 'main', 'res', 'values');
fs.mkdirSync(valuesDir, { recursive: true });

fs.writeFileSync(
  path.join(valuesDir, 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#080808</color>
</resources>
`,
  'utf8',
);

fs.writeFileSync(
  path.join(valuesDir, 'colors.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#080808</color>
    <color name="colorPrimaryDark">#080808</color>
    <color name="colorAccent">#DDAA18</color>
</resources>
`,
  'utf8',
);

fs.writeFileSync(
  path.join(valuesDir, 'styles.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="colorPrimary">@color/colorPrimary</item>
        <item name="colorPrimaryDark">@color/colorPrimaryDark</item>
        <item name="colorAccent">@color/colorAccent</item>
        <item name="android:windowBackground">#080808</item>
        <item name="android:statusBarColor">#080808</item>
        <item name="android:navigationBarColor">#080808</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:windowBackground">#080808</item>
        <item name="android:statusBarColor">#080808</item>
        <item name="android:navigationBarColor">#080808</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="windowSplashScreenBackground">#080808</item>
        <item name="android:windowBackground">#080808</item>
        <item name="android:statusBarColor">#080808</item>
        <item name="android:navigationBarColor">#080808</item>
    </style>
</resources>
`,
  'utf8',
);

// 4. Copy brand PWA icons into Android mipmap launcher slots
const publicDir = path.join(root, 'public');
const iconFull = path.join(publicDir, 'pwa-512x512.png');
const iconMaskable = path.join(publicDir, 'pwa-maskable-512x512.png');
const iconSmall = path.join(publicDir, 'pwa-192x192.png');

const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
const mipmapDensities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];

if (fs.existsSync(iconFull)) {
  for (const density of mipmapDensities) {
    const dir = path.join(resDir, `mipmap-${density}`);
    if (!fs.existsSync(dir)) continue;
    const launcherSrc =
      (density === 'mdpi' || density === 'hdpi') && fs.existsSync(iconSmall)
        ? iconSmall
        : iconFull;
    fs.copyFileSync(launcherSrc, path.join(dir, 'ic_launcher.png'));
    fs.copyFileSync(launcherSrc, path.join(dir, 'ic_launcher_round.png'));
    fs.copyFileSync(
      fs.existsSync(iconMaskable) ? iconMaskable : iconFull,
      path.join(dir, 'ic_launcher_foreground.png'),
    );
  }
  console.log('Copied OVOBRIAN TECH FOOTBALL icons into Android mipmap directories.');
}

// Remove unused adaptive background drawable XML conflicts if present
const splashDrawable = path.join(resDir, 'drawable', 'splash.png');
if (!fs.existsSync(splashDrawable) && fs.existsSync(iconFull)) {
  // Keep splash screen clean via windowSplashScreenBackground above
}
