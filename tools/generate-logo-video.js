// Replaces assets/video/logo_animation.mp4 with a generic "MP" animation
// (same name, 1240x1920, 30fps, 4s). Needs ffmpeg on PATH.
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
GlobalFonts.registerFromPath(path.join(__dirname, '..', 'fonts', 'NotoSans-Bold.ttf'), 'BrandBold');
const W = 1240, H = 1920, FPS = 30, N = 120, GREEN = '#1B7F5A';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logo-'));
const ease = (t) => 1 - Math.pow(1 - t, 3);
for (let f = 0; f < N; f++) {
  const c = createCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
  // 5 bars growing one after another, then text fades in
  for (let i = 0; i < 5; i++) {
    const t = Math.min(1, Math.max(0, (f - i * 8) / 30));
    const h = 700 * ease(t), x = 220 + i * 170;
    ctx.fillStyle = GREEN;
    ctx.beginPath(); ctx.roundRect(x, 1200 - h, 110, h, 55); ctx.fill();
  }
  const a = Math.min(1, Math.max(0, (f - 60) / 30));
  ctx.globalAlpha = a; ctx.fillStyle = GREEN;
  ctx.textAlign = 'center'; ctx.font = '260px BrandBold';
  ctx.fillText('MP', W / 2, 1480);
  fs.writeFileSync(path.join(dir, `f${String(f).padStart(3, '0')}.png`), c.toBuffer('image/png'));
}
const out = path.join(__dirname, '..', '..', 'absher_app', 'assets', 'video', 'logo_animation.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(dir, 'f%03d.png'),
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
fs.rmSync(dir, { recursive: true, force: true });
console.log('wrote', out);
