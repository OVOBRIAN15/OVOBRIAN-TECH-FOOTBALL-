# OVOBRIAN TECH FOOTBALL

A modern, mobile-first football information and match-analysis platform built around a premium black-and-gold experience.

[![Download Android APK](https://img.shields.io/badge/Download_Android_APK-Latest_Release-DDAA18?style=for-the-badge&logo=android&logoColor=080808)](https://github.com/OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-/releases/latest/download/CORRECT.SCORE.V1.0.0.apk)

- **Project status:** Live & actively updated
- **Android APK (Latest · 11.9 MB):** [Download `CORRECT.SCORE.V1.0.0.apk`](https://github.com/OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-/releases/latest/download/CORRECT.SCORE.V1.0.0.apk) · [View Latest Release Page](https://github.com/OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-/releases/latest)

## About
OVOBRIAN TECH brings football fixtures, match information, team statistics, historical results, and an in-app assistant together in one application.
The project is being developed with a responsive web experience first, with Android packaging and public app distribution planned as a subsequent release.
Features
The following features are part of the project scope. Availability may vary while development continues.
Football fixtures — browse scheduled matches and competitions.
Match information and analysis — view available match details and statistical context.
Team performance — explore team form and performance information where reliable data is available.
Match history — review previous results and head-to-head information.
AI assistant — ask football-related questions and get help understanding application features and statistics.
Optional accounts — guest access remains available; users may choose to sign in with supported authentication methods.
Feedback and support — send comments, suggestions, and support requests.
Responsive interface — designed for mobile screens as well as larger displays.
Design
The application uses a premium visual identity:
Black and dark-charcoal surfaces
Gold accents and borders
Clear typography and rounded interface components
Mobile-first layouts
Technology
The exact stack may evolve as the project develops. The current project is being developed as a web application, with Android packaging planned using Capacitor. Backend services and integrations are configured in the project environment.
Screenshots
Add screenshots of the current application in a screenshots/ folder, then update the image paths below.

Try the application
Add your deployed website URL here when it is ready:
Web app: Coming soon
## Download the Android app

- **Direct APK download (always latest):** [`CORRECT.SCORE.V1.0.0.apk` (11.9 MB)](https://github.com/OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-/releases/latest/download/CORRECT.SCORE.V1.0.0.apk)
- **GitHub Latest Release page:** [View Latest Release](https://github.com/OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-/releases/latest)

How to install:
1. Tap the **Download `CORRECT.SCORE.V1.0.0.apk`** link above (or open the [Latest Release page](https://github.com/OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-/releases/latest)).
2. Wait for `CORRECT.SCORE.V1.0.0.apk` to finish downloading.
3. Open the downloaded file on your Android phone and follow the installation prompts (allow "Install unknown apps" if asked).

Only download releases published from this official repository.

### Build the Android APK from GitHub Actions
This repository includes a Capacitor configuration (`capacitor.config.ts`) and an automated workflow template (`android-build/build-apk.yml`). To enable automatic APK builds on GitHub without requiring workflow push permissions here, copy `android-build/build-apk.yml` into `.github/workflows/build-apk.yml` directly inside your GitHub repository (via **Add file → Create new file**):
1. Open the **Actions** tab on GitHub and select **Build Android APK**.
2. Click **Run workflow** (optionally set a custom `server_url`, `app_version`, and check **publish_release** to update the latest release automatically).
3. Download the generated `CORRECT.SCORE.V<version>.apk` from the workflow run's **Artifacts** (or from **Releases** when publishing a tag like `v1.0.1`).
4. Optional: To produce a signed release APK instead of a debug APK, add GitHub repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`.

Development
This project is actively being developed. Features, interface details, integrations, and compatibility may change between releases.
Local setup
The precise setup commands depend on the repository's current framework and package scripts.
Install Git and the appropriate Node.js version for the project.
Clone this repository:
git clone https://github.com/OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-.git
cd OVOBRIAN-TECH-FOOTBALL-
Install dependencies using the package manager and lockfile used by the project.
Configure required environment variables using the project's example environment file or setup documentation.
Start the development server using the script defined in package.json.
Security: Never commit API keys, passwords, signing keys, private tokens, or production secrets. Keep them in local environment files that are excluded from Git, or in your hosting provider's secret manager.
## Roadmap
- [x] Establish the OVOBRIAN TECH project and visual direction
- [ ] Complete and verify core application features
- [ ] Verify football data sources and time-zone handling
- [ ] Complete assistant response and chat experience
- [ ] Verify optional authentication and data persistence
- [ ] Test feedback and email notification delivery
- [x] Package and test the Android application
- [x] Publish the Android APK through GitHub Releases
- [x] Add the official APK download link to the application and README
Feedback and contact
For project questions, suggestions, or support, use the application's feedback feature when available.
Project contact: tumusiimeryanpro@gmail.com
Please do not include passwords, API keys, or other sensitive information in public issues or messages.
Responsible use
OVOBRIAN TECH is intended to provide football information and statistical context. Match information can change, statistics may be incomplete, and no analysis can guarantee the outcome of a match. Check current, reliable sources when making decisions.
License
No open-source license has been specified yet. Unless a license is added to this repository, all rights are reserved by the project owner. Do not assume that the source code may be reused, redistributed, or modified.
