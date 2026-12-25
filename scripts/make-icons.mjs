// Generates PNG icons from public/icon.svg for Electron + Capacitor.
import sharp from 'sharp';
import { mkdirSync } from 'fs';

const svg = 'public/icon.svg';
const sizes = [
  { out: 'build/icon.png', size: 512 },
  { out: 'electron/tray.png', size: 32 },
  { out: 'android/app/src/main/res/mipmap-mdpi/ic_launcher.png', size: 48 },
  { out: 'android/app/src/main/res/mipmap-hdpi/ic_launcher.png', size: 72 },
  { out: 'android/app/src/main/res/mipmap-xhdpi/ic_launcher.png', size: 96 },
  { out: 'android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png', size: 144 },
  { out: 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', size: 192 },
];

for (const { out, size } of sizes) {
  const dir = out.split('/').slice(0, -1).join('/');
  if (dir) mkdirSync(dir, { recursive: true });
  try {
    await sharp(svg).resize(size, size).png().toFile(out);
    console.log('wrote', out);
  } catch (e) {
    console.error('FAILED', out, e.message);
  }
}
