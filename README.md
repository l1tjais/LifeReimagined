# LifeReimagined

A calm, local-first personal life manager for **Windows** and **Android** — built to help you spend less time pulled into screens and more time living in the real world.

## Features
- **Clean Day 0 Setup** — zero fake numbers, live mini-app preview, 24-hour reality mirror, bill due days & subscriptions, press-and-hold Day 0 seal, and edge-to-edge Android ergonomics.
- **Today (Dashboard)** — interactive habit pills, honest safe-to-spend fallback, upcoming bills, customizable card visibility, adaptive context modes (*Home / Work / Commute / Outdoors*), and hold-to-seal evening ritual.
- **Health, Money, Meals, Plans & Life** — habits & keystone streak, weight chart with progress photos, sleep & morning light, energy insights, savings bins & debt snowball, meal planning & shopping aisles, focus timer, GPS walks, reading tracker, and memory jar.
- **Local-First & Private** — all personal data stays on your device. Optional direct PC-to-Android Wi-Fi sync uses QR pairing and a temporary 6-digit PIN — zero cloud accounts.

## Automatic Updates from GitHub
Every `v*` tag triggers [GitHub Actions](.github/workflows/release.yml) to build and publish:
- **Windows:** `LifeReimagined-Setup-<version>.exe` + `latest.yml` (updated in-app via `electron-updater`).
- **Android:** `web-bundle.zip` for **instant in-app OTA updates** (no reinstall required) via `@capgo/capacitor-updater` in free manual mode, plus a permanently signed `LifeReimagined-<version>.apk` fallback whenever native plugins change (`NATIVE_SCHEMA` in `src/lib/version.ts`).

Open **Settings → Updates** anytime to check and install updates.

## Development
```bash
npm install
npm run dev          # Live web preview
npm run build        # Production build
npx cap sync android # Sync Capacitor Android project
```
