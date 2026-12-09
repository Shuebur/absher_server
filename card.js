// Member card PNG.
//
// Two layers:
//   1) assets/card-bg.png  - FIXED background: colours, the DEMO / SAMPLE watermarks
//                            (diagonal mark, header, bottom strip) and the photo frame.
//                            Made by `node tools/generate-card-bg.js` (drawBackground below).
//   2) renderCard()        - draws on top: photo, Arabic labels, the user's values and
//                            the notice under the photo.
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');

GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'NotoSans-Regular.ttf'), 'DemoSans');
GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'NotoSans-Bold.ttf'), 'DemoSansBold');
GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'NotoSansArabic-Regular.ttf'), 'DemoArab');
GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'NotoSansArabic-Bold.ttf'), 'DemoArabBold');

const BG_FILE = path.join(__dirname, 'assets', 'card-bg.png');

const W = 556;
const H = 333;
const SCALE = 2; // output is 1112x666 for sharp text
const GREEN = '#1B7F5A';

const LAYOUT = {
  photo: { x: 30, y: 70, w: 105, h: 135, r: 8 },
  nameAr: { x: W - 24, y: 76, maxW: 360 },
  nameEn: { x: W - 24, y: 96, maxW: 360 },
  rowY: (i) => 122 + i * 26,
  // columns are read right-to-left: label at xRight, value left of it
  columns: [
    {
      xRight: W - 24, labelW: 78, valueW: 120,
      rows: [
        ['رقم العضوية', 'id_number'],
        ['تاريخ الميلاد', 'date_of_birth'],
        ['الجنسية', 'nationality_ar'],
        ['المهنة', 'profession_ar'],
        ['مكان الإصدار', 'place_of_issue_ar'],
        ['صاحب العمل', 'employer_name_ar'],
      ],
    },
    {
      xRight: W - 250, labelW: 82, valueW: 75,
      rows: [
        ['تاريخ الانتهاء', 'id_expiry_date'],
        ['مكان الميلاد', 'place_of_birth_ar'],
        ['الديانة', 'religion_ar'],
        ['رقم صاحب العمل', 'employer_id'],
        ['موقع العمل', 'work_location_ar'],
      ],
    },
  ],
  version: { label: 'رقم النسخة', x: 135, labelY: 226, valueY: 244, maxW: 105 },
  // notice in the photo column under the card version, wrapped to its width (RTL)
  notice: {
    text: 'يُمنع تعديل أو استخدام هذه البيانات لغير الغرض المخصص لها',
    x: 135, y: 257, maxW: 105, lineH: 10, size: 8.5,
  },
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Draws text shrinking the font until it fits maxW. */
function fit(ctx, text, x, y, maxW, size, bold, align, rtl) {
  const fam = bold ? 'DemoArabBold, DemoSansBold' : 'DemoArab, DemoSans';
  let s = size;
  ctx.font = `${s}px ${fam}`;
  while (s > 8 && ctx.measureText(text).width > maxW) ctx.font = `${--s}px ${fam}`;
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.direction = 'ltr';
}

/** Draws RTL text right-aligned at x, wrapped on spaces to lines of at most maxW. */
function wrapRtl(ctx, text, x, y, maxW, lineH, size) {
  ctx.font = `${size}px DemoArab, DemoSans`;
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (line && ctx.measureText(next).width > maxW) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineH));
  ctx.direction = 'ltr';
}

/** Layer 1: everything that is the same on every card. */
function drawBackground(ctx) {
  roundRect(ctx, 0, 0, W, H, 22);
  ctx.save();
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(1, '#E3F2EC');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // diagonal watermark
  ctx.save();
  ctx.translate(W / 2 + 40, H / 2 + 20);
  ctx.rotate(-0.33);
  ctx.fillStyle = 'rgba(198,40,40,0.13)';
  ctx.font = '64px DemoSansBold';
  ctx.textAlign = 'center';
  ctx.fillText('DEMO / SAMPLE', 0, 0);
  ctx.restore();

  // bottom strip
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, H - 44, W, 44);
  ctx.restore();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '22px DemoSansBold';
  ctx.textAlign = 'center';
  ctx.fillText('DEMO / SAMPLE — NOT A REAL ID', W / 2, H - 15);

  // header
  ctx.fillStyle = '#C62828';
  ctx.font = '15px DemoSansBold';
  ctx.textAlign = 'left';
  ctx.fillText('DEMO / SAMPLE MEMBER CARD', 24, 36);
  ctx.fillStyle = GREEN;
  ctx.font = '18px DemoSansBold';
  ctx.textAlign = 'right';
  ctx.fillText('Member Portal Demo', W - 24, 36);

  // empty photo frame
  const p = LAYOUT.photo;
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, p.x, p.y, p.w, p.h, p.r);
  ctx.fill();
}

/** PNG buffer of the background alone, at output size. */
function renderBackground() {
  const c = createCanvas(W * SCALE, H * SCALE);
  const ctx = c.getContext('2d');
  ctx.scale(SCALE, SCALE);
  drawBackground(ctx);
  return c.toBuffer('image/png');
}

let bgPromise = null;
/** Loads assets/card-bg.png once; falls back to drawing it if the file is missing. */
function background() {
  if (!bgPromise) {
    bgPromise = loadImage(fs.existsSync(BG_FILE) ? fs.readFileSync(BG_FILE) : renderBackground()).catch(
      (err) => {
        bgPromise = null;
        throw err;
      }
    );
  }
  return bgPromise;
}

/** Layer 2: photo, labels and the user's values on top of the fixed background. */
async function renderCard(cust, photo) {
  const c = createCanvas(W * SCALE, H * SCALE);
  const ctx = c.getContext('2d');
  ctx.drawImage(await background(), 0, 0, W * SCALE, H * SCALE);
  ctx.scale(SCALE, SCALE);

  // photo, or a placeholder silhouette
  const p = LAYOUT.photo;
  let drawn = false;
  if (photo) {
    try {
      const img = await loadImage(photo);
      const box = p.w / p.h; // "cover" crop
      let sw = img.width, sh = img.height;
      if (sw / sh > box) sw = sh * box; else sh = sw / box;
      ctx.save();
      roundRect(ctx, p.x, p.y, p.w, p.h, p.r);
      ctx.clip();
      ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, p.x, p.y, p.w, p.h);
      ctx.restore();
      drawn = true;
    } catch {
      /* unreadable photo -> placeholder */
    }
  }
  if (!drawn) {
    const cx = p.x + p.w / 2;
    ctx.fillStyle = '#9CC9B5';
    ctx.beginPath();
    ctx.arc(cx, p.y + 45, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, p.y + p.h, 45, 42, 0, Math.PI, 0);
    ctx.fill();
  }

  const val = (v) => (v == null || v === '' ? '-' : String(v));

  ctx.fillStyle = '#1F2A25';
  fit(ctx, val(cust.name_ar), LAYOUT.nameAr.x, LAYOUT.nameAr.y, LAYOUT.nameAr.maxW, 20, true, 'right', true);
  ctx.fillStyle = '#44524C';
  fit(ctx, val(cust.name_en), LAYOUT.nameEn.x, LAYOUT.nameEn.y, LAYOUT.nameEn.maxW, 12, false, 'right', false);

  for (const col of LAYOUT.columns) {
    col.rows.forEach(([label, key], i) => {
      const y = LAYOUT.rowY(i);
      ctx.fillStyle = '#6B7B74';
      fit(ctx, label + ':', col.xRight, y, col.labelW, 11, false, 'right', true);
      ctx.fillStyle = '#1F2A25';
      fit(ctx, val(cust[key]), col.xRight - col.labelW - 6, y, col.valueW, 13, true, 'right', true);
    });
  }
  const v = LAYOUT.version;
  ctx.fillStyle = '#6B7B74';
  fit(ctx, v.label + ':', v.x, v.labelY, v.maxW, 11, false, 'right', true);
  ctx.fillStyle = '#44524C';
  fit(ctx, val(cust.id_card_version_ar), v.x, v.valueY, v.maxW, 12, true, 'right', true);

  const n = LAYOUT.notice;
  ctx.fillStyle = '#6B7B74';
  wrapRtl(ctx, n.text, n.x, n.y, n.maxW, n.lineH, n.size);

  return c.toBuffer('image/png');
}

module.exports = { renderCard, renderBackground, BG_FILE };
