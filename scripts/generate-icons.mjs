/**
 * Generates the app icon PNGs in assets/ from the vector artwork below.
 * Run with `npm run icons` after changing the design.
 *
 * Outputs (1024x1024):
 *   icon.png                 iOS / store icon, full-bleed and opaque
 *   adaptive-icon.png        Android adaptive foreground (inside the 66% safe zone)
 *   adaptive-background.png  Android adaptive background
 *   adaptive-monochrome.png  Android 13+ themed icon silhouette
 *   splash-icon.png          Logo on transparency, for a splash screen
 */
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync, mkdirSync } from 'node:fs';

const out = new URL('../assets/', import.meta.url);
mkdirSync(out, { recursive: true });

// Artwork in a 100x100 unit box, centered at (50,50).
const defs = `
  <linearGradient id="shield" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#34D399"/>
    <stop offset="1" stop-color="#047857"/>
  </linearGradient>
  <linearGradient id="shieldEdge" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#A7F3D0"/>
    <stop offset="1" stop-color="#059669"/>
  </linearGradient>
  <radialGradient id="iris" cx="0.5" cy="0.4" r="0.6">
    <stop offset="0" stop-color="#10B981"/>
    <stop offset="1" stop-color="#065F46"/>
  </radialGradient>
  <radialGradient id="bgGlow" cx="0.5" cy="0.38" r="0.7">
    <stop offset="0" stop-color="#0B3B2E"/>
    <stop offset="0.6" stop-color="#0F172A"/>
    <stop offset="1" stop-color="#090D16"/>
  </radialGradient>`;

const SHIELD = 'M50 4 L88 17 V45 C88 70 71 88 50 96 C29 88 12 70 12 45 V17 Z';
const EYE = 'M22 51 Q50 25 78 51 Q50 77 22 51 Z';

const artwork = `
  <path d="${SHIELD}" fill="url(#shield)" stroke="url(#shieldEdge)" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M50 4 V96 C29 88 12 70 12 45 V17 Z" fill="#FFFFFF" opacity="0.10"/>
  <path d="${EYE}" fill="#F8FAFC"/>
  <circle cx="50" cy="51" r="13" fill="url(#iris)" stroke="#064E3B" stroke-width="1.2"/>
  <circle cx="50" cy="51" r="6.6" fill="#0B1220"/>
  <circle cx="53.6" cy="47.4" r="2.3" fill="#FFFFFF" opacity="0.9"/>`;

// Single-colour silhouette for Android 13+ themed icons: eye and hole cut out of the shield.
const mono = `
  <mask id="cut">
    <rect width="100" height="100" fill="white"/>
    <path d="${EYE}" fill="black"/>
    <circle cx="50" cy="51" r="13" fill="white"/>
    <circle cx="50" cy="51" r="6.6" fill="black"/>
  </mask>
  <path d="${SHIELD}" fill="#FFFFFF" mask="url(#cut)"/>`;

const svg = (body, { bg = false, scale = 1 } = {}) => `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100">
  <defs>${defs}</defs>
  ${bg ? '<rect width="100" height="100" fill="url(#bgGlow)"/>' : ''}
  <g transform="translate(50 50) scale(${scale}) translate(-50 -50)">${body}</g>
</svg>`;

const files = {
  // iOS / store icon: full-bleed, opaque (the OS applies its own corner mask).
  'icon.svg': svg(artwork, { bg: true, scale: 0.78 }),
  // Android adaptive icon layers. Foreground stays inside the 66% safe zone.
  'adaptive-icon.svg': svg(artwork, { scale: 0.56 }),
  'adaptive-background.svg': svg('', { bg: true }),
  'adaptive-monochrome.svg': svg(mono, { scale: 0.56 }),
  // Splash / in-app logo: artwork only on transparency.
  'splash-icon.svg': svg(artwork, { scale: 0.92 }),
};

for (const [name, content] of Object.entries(files)) {
    const png = new Resvg(content, { fitTo: { mode: 'width', value: 1024 } }).render().asPng();
  writeFileSync(new URL(name.replace('.svg', '.png'), out), png);
}

console.log(`Wrote ${Object.keys(files).length} icons to assets/`);
