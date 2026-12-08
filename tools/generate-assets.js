// Generates generic, non-government placeholder images with the SAME file
// names and sizes the Flutter app already uses, so no Dart code changes.
// Run: node tools/generate-assets.js
const fs = require('fs');
const path = require('path');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');

// Bundled Noto Sans (../fonts) so output is the same on every machine.
GlobalFonts.registerFromPath(path.join(__dirname, '..', 'fonts', 'NotoSans-Regular.ttf'), 'Brand');
GlobalFonts.registerFromPath(path.join(__dirname, '..', 'fonts', 'NotoSans-Bold.ttf'), 'BrandBold');

const OUT = path.join(__dirname, '..', '..', 'absher_app', 'assets', 'images');
const GREEN = '#1B7F5A';
const GREEN_LIGHT = '#E3F2EC';

function save(name, canvas) {
  fs.writeFileSync(path.join(OUT, name), canvas.toBuffer('image/png'));
  console.log('wrote', name, canvas.width + 'x' + canvas.height);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 1) absher_brand.png (272x418): generic "MP" mark that fills the whole canvas
// like the original logo did. Green letters on a TRANSPARENT background: the app
// tints this image with ColorFilter(srcIn), so only the letter shapes may be opaque.
function brand() {
  const c = createCanvas(272, 418);
  const ctx = c.getContext('2d');
  ctx.fillStyle = GREEN;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '230px BrandBold';
  ctx.fillText('M', 136, 105);
  ctx.fillText('P', 136, 310);
  save('absher_brand.png', c);
}

// 2) moi_emblem.png (417x418): neutral round badge, transparent bg
function emblem() {
  const c = createCanvas(417, 418);
  const ctx = c.getContext('2d');
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(208, 209, 190, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(208, 209, 160, 0, Math.PI * 2);
  ctx.stroke();
  // simple star
  ctx.fillStyle = GREEN;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r2 = i % 2 === 0 ? 100 : 42;
    ctx.lineTo(208 + r2 * Math.cos(a), 218 + r2 * Math.sin(a));
  }
  ctx.closePath();
  ctx.fill();
  save('moi_emblem.png', c);
}

// 3) digital_id_bg.png / digital_id_landscape_bg.png (556x333): generic member card
function card(name) {
  const W = 556, H = 333;
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  roundRect(ctx, 0, 0, W, H, 22);
  ctx.save();
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(1, GREEN_LIGHT);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // subtle wave lines
  ctx.strokeStyle = 'rgba(27,127,90,0.10)';
  ctx.lineWidth = 2;
  for (let k = 0; k < 14; k++) {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 8) {
      ctx.lineTo(x, 120 + k * 12 + Math.sin(x / 60 + k / 3) * 18);
    }
    ctx.stroke();
  }
  // big diagonal watermark
  ctx.save();
  ctx.translate(W / 2 + 60, H / 2 + 30);
  ctx.rotate(-0.35);
  ctx.fillStyle = 'rgba(200,30,30,0.10)';
  ctx.font = '72px BrandBold';
  ctx.textAlign = 'center';
  ctx.fillText('DEMO / SAMPLE', 0, 0);
  ctx.restore();
  ctx.restore();
  // header
  ctx.fillStyle = GREEN;
  ctx.font = '22px BrandBold';
  ctx.textAlign = 'right';
  ctx.fillText('SAMPLE MEMBER CARD', W - 24, 40);
  ctx.font = '15px Brand';
  ctx.fillText('Member Portal', W - 24, 62);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#C62828';
  ctx.font = '15px BrandBold';
  ctx.fillText('DEMO - NOT A REAL ID', 24, 40);
  // photo placeholder area (kept where the app overlays the photo)
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  roundRect(ctx, 30, 95, 105, 135, 8);
  ctx.fill();
  save(name, c);
}

// 4) app_icon_android.png (2138x2138)
function icon() {
  const S = 2138;
  const c = createCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = GREEN;
  roundRect(ctx, 369, 369, 1400, 1400, 300);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '720px BrandBold';
  ctx.fillText('MP', S / 2, S / 2 + 20);
  save('app_icon_android.png', c);
}

brand();
emblem();
card('digital_id_bg.png');
card('digital_id_landscape_bg.png');
icon();
