// Generates PNG icons & branded dark-indigo splashes from public/icon.svg for Electron + Capacitor.
import sharp from 'sharp';
import { mkdirSync } from 'fs';

const svg = 'public/icon.svg';

// Transparent-background sunrise emblem safely inside the inner ~62% adaptive/splash safe zone.
const foregroundSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f2d9ae"/>
      <stop offset="100%" stop-color="#d6ad83"/>
    </linearGradient>
  </defs>
  <g transform="translate(256 256) scale(0.62) translate(-256 -270)">
    <circle cx="256" cy="260" r="106" fill="url(#sun)"/>
    <rect x="122" y="308" width="268" height="16" rx="8" fill="#e7c9a5"/>
    <rect x="154" y="348" width="204" height="13" rx="6.5" fill="#e7c9a5" opacity="0.62"/>
    <rect x="188" y="386" width="136" height="11" rx="5.5" fill="#e7c9a5" opacity="0.34"/>
  </g>
</svg>`);

// Round launcher icon with circular mask over the full gradient tile.
const roundMaskSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#3a4a6b"/>
      <stop offset="100%" stop-color="#252e3d"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f2d9ae"/>
      <stop offset="100%" stop-color="#d6ad83"/>
    </linearGradient>
  </defs>
  <circle cx="256" cy="256" r="256" fill="url(#bg)"/>
  <circle cx="256" cy="276" r="102" fill="url(#sun)"/>
  <rect x="130" y="320" width="252" height="14" rx="7" fill="#e7c9a5"/>
  <rect x="160" y="358" width="192" height="12" rx="6" fill="#e7c9a5" opacity="0.55"/>
  <rect x="192" y="394" width="128" height="10" rx="5" fill="#e7c9a5" opacity="0.3"/>
</svg>`);

const launcherSizes = [
  { out: 'build/icon.png', size: 512 },
  { out: 'electron/tray.png', size: 32 },
  { out: 'android/app/src/main/res/mipmap-mdpi/ic_launcher.png', size: 48 },
  { out: 'android/app/src/main/res/mipmap-hdpi/ic_launcher.png', size: 72 },
  { out: 'android/app/src/main/res/mipmap-xhdpi/ic_launcher.png', size: 96 },
  { out: 'android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png', size: 144 },
  { out: 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', size: 192 },
];

const roundSizes = [
  { out: 'android/app/src/main/res/mipmap-mdpi/ic_launcher_round.png', size: 48 },
  { out: 'android/app/src/main/res/mipmap-hdpi/ic_launcher_round.png', size: 72 },
  { out: 'android/app/src/main/res/mipmap-xhdpi/ic_launcher_round.png', size: 96 },
  { out: 'android/app/src/main/res/mipmap-xxhdpi/ic_launcher_round.png', size: 144 },
  { out: 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png', size: 192 },
];

const foregroundSizes = [
  { out: 'android/app/src/main/res/mipmap-mdpi/ic_launcher_foreground.png', size: 108 },
  { out: 'android/app/src/main/res/mipmap-hdpi/ic_launcher_foreground.png', size: 162 },
  { out: 'android/app/src/main/res/mipmap-xhdpi/ic_launcher_foreground.png', size: 216 },
  { out: 'android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png', size: 324 },
  { out: 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png', size: 432 },
];

const splashSizes = [
  { out: 'android/app/src/main/res/drawable/splash.png', width: 480, height: 320 },
  { out: 'android/app/src/main/res/drawable-land-mdpi/splash.png', width: 480, height: 320 },
  { out: 'android/app/src/main/res/drawable-land-hdpi/splash.png', width: 800, height: 480 },
  { out: 'android/app/src/main/res/drawable-land-xhdpi/splash.png', width: 1280, height: 720 },
  { out: 'android/app/src/main/res/drawable-land-xxhdpi/splash.png', width: 1600, height: 960 },
  { out: 'android/app/src/main/res/drawable-land-xxxhdpi/splash.png', width: 1920, height: 1280 },
  { out: 'android/app/src/main/res/drawable-port-mdpi/splash.png', width: 320, height: 480 },
  { out: 'android/app/src/main/res/drawable-port-hdpi/splash.png', width: 480, height: 800 },
  { out: 'android/app/src/main/res/drawable-port-xhdpi/splash.png', width: 720, height: 1280 },
  { out: 'android/app/src/main/res/drawable-port-xxhdpi/splash.png', width: 960, height: 1600 },
  { out: 'android/app/src/main/res/drawable-port-xxxhdpi/splash.png', width: 1280, height: 1920 },
];

const ensureDir = (out) => {
  const dir = out.split('/').slice(0, -1).join('/');
  if (dir) mkdirSync(dir, { recursive: true });
};

for (const { out, size } of launcherSizes) {
  ensureDir(out);
  await sharp(svg).resize(size, size).png().toFile(out);
  console.log('wrote', out);
}

for (const { out, size } of roundSizes) {
  ensureDir(out);
  await sharp(roundMaskSvg).resize(size, size).png().toFile(out);
  console.log('wrote', out);
}

for (const { out, size } of foregroundSizes) {
  ensureDir(out);
  await sharp(foregroundSvg).resize(size, size).png().toFile(out);
  console.log('wrote', out);
}

for (const { out, width, height } of splashSizes) {
  ensureDir(out);
  const iconSize = Math.round(Math.min(width, height) * 0.34);
  const emblem = await sharp(svg).resize(iconSize, iconSize).png().toBuffer();
  await sharp({
    create: { width, height, channels: 4, background: { r: 20, g: 26, b: 43, alpha: 1 } },
  })
    .composite([{ input: emblem, gravity: 'center' }])
    .png()
    .toFile(out);
  console.log('wrote', out);
}
