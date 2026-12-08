// DEMO / MOCK customer portal API — for API testing and Flutter integration only.
// Every value returned here is fake sample data. Not affiliated with any government.
//
// This file only builds and exports the Express app:
//   local  -> server.js  (node server.js)
//   Vercel -> api/index.js
require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');
const cors = require('cors');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const db = require('./db');

// On Vercel there is no default admin key: it must be set in the project settings.
const ADMIN_KEY = process.env.ADMIN_KEY || (process.env.VERCEL ? null : 'demo-admin-key');

// Bundled font so the PNG text renders even where no system fonts exist (e.g. Vercel).
GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'NotoSans-Regular.ttf'), 'DemoSans');
GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'NotoSans-Bold.ttf'), 'DemoSansBold');
GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'NotoSansArabic-Regular.ttf'), 'DemoArab');
GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'NotoSansArabic-Bold.ttf'), 'DemoArabBold');

const app = express();
app.set('trust proxy', true); // correct https:// in image URLs behind Vercel / Nginx
app.use(cors());
app.use(express.json());

// ---- request logger (method, path, auth header, body without password) ----
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const body =
      req.body && Object.keys(req.body).length
        ? `\n    Body: ${JSON.stringify({ ...req.body, ...(req.body.password ? { password: '***' } : {}) })}`
        : '';
    console.log(
      `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start}ms)` +
        `\n    Authorization: ${req.headers.authorization || '(none)'}` +
        body
    );
  });
  next();
});

// ---- auth middleware: accepts "Bearer <token>" or "Token <token>", looks it up in PostgreSQL ----
async function requireToken(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const match = header.match(/^(Bearer|Token)\s+(.+)$/i);
    const customer = match ? await db.findCustomerByToken(match[2].trim()) : null;
    if (!customer || customer.status !== 'active') {
      return res.status(401).json({ status: 'error', message: 'Invalid or missing token' });
    }
    req.customer = customer;
    next();
  } catch (err) {
    next(err);
  }
}

const baseUrlOf = (req) => `${req.protocol}://${req.get('host')}`;

// ---- PNG helpers ----
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function renderAvatar() {
  const c = createCanvas(240, 300);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#E3F2EC';
  ctx.fillRect(0, 0, 240, 300);
  ctx.fillStyle = '#9CC9B5';
  ctx.beginPath();
  ctx.arc(120, 110, 55, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(120, 280, 95, 85, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#C62828';
  ctx.font = '26px DemoSansBold';
  ctx.textAlign = 'center';
  ctx.fillText('SAMPLE', 120, 40);
  return c.toBuffer('image/png');
}

function renderCard(cust) {
  const S = 2; // render at 2x for sharpness
  const c = createCanvas(556 * S, 333 * S);
  const ctx = c.getContext('2d');
  ctx.scale(S, S);
  const w = 556, h = 333, green = '#1B7F5A';

  roundRect(ctx, 0, 0, w, h, 22);
  ctx.save();
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(1, '#E3F2EC');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2 + 40, h / 2 + 20);
  ctx.rotate(-0.33);
  ctx.fillStyle = 'rgba(198,40,40,0.13)';
  ctx.font = '64px DemoSansBold';
  ctx.textAlign = 'center';
  ctx.fillText('DEMO / SAMPLE', 0, 0);
  ctx.restore();
  ctx.fillStyle = green;
  ctx.fillRect(0, h - 44, w, 44);
  ctx.restore();

  ctx.fillStyle = '#C62828';
  ctx.font = '15px DemoSansBold';
  ctx.textAlign = 'left';
  ctx.fillText('DEMO / SAMPLE MEMBER CARD', 24, 36);
  ctx.fillStyle = green;
  ctx.font = '18px DemoSansBold';
  ctx.textAlign = 'right';
  ctx.fillText('Member Portal Demo', w - 24, 36);

  // photo placeholder
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, 30, 70, 105, 135, 8);
  ctx.fill();
  ctx.fillStyle = '#9CC9B5';
  ctx.beginPath();
  ctx.arc(82, 115, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(82, 205, 45, 42, 0, Math.PI, 0);
  ctx.fill();

  // Text in Arabic (right-to-left), English name underneath.
  const fit = (text, x, y, maxW, size, bold, align) => {
    const fam = bold ? 'DemoArabBold, DemoSansBold' : 'DemoArab, DemoSans';
    let s = size;
    ctx.font = `${s}px ${fam}`;
    while (s > 8 && ctx.measureText(text).width > maxW) ctx.font = `${--s}px ${fam}`;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };
  const val = (v) => (v == null || v === '' ? '-' : String(v));

  ctx.direction = 'rtl';
  ctx.fillStyle = '#1F2A25';
  fit(val(cust.name_ar), w - 24, 76, 360, 20, true, 'right');
  ctx.direction = 'ltr';
  ctx.fillStyle = '#44524C';
  fit(val(cust.name_en), w - 24, 96, 360, 12, false, 'right');

  // two columns of [Arabic label, value], read right-to-left
  const right = [
    ['رقم العضوية', cust.id_number],
    ['تاريخ الميلاد', cust.date_of_birth],
    ['الجنسية', cust.nationality_ar],
    ['المهنة', cust.profession_ar],
    ['مكان الإصدار', cust.place_of_issue_ar],
    ['صاحب العمل', cust.employer_name_ar],
  ];
  const left = [
    ['تاريخ الانتهاء', cust.id_expiry_date],
    ['مكان الميلاد', cust.place_of_birth_ar],
    ['الديانة', cust.religion_ar],
    ['رقم صاحب العمل', cust.employer_id],
    ['موقع العمل', cust.work_location_ar],
  ];
  const drawCol = (rows, xRight, labelW, valueW) => {
    rows.forEach(([label, value], i) => {
      const y = 122 + i * 26;
      ctx.direction = 'rtl';
      ctx.fillStyle = '#6B7B74';
      fit(label + ':', xRight, y, labelW, 11, false, 'right');
      ctx.fillStyle = '#1F2A25';
      fit(val(value), xRight - labelW - 6, y, valueW, 13, true, 'right');
    });
  };
  drawCol(right, w - 24, 78, 120);
  drawCol(left, w - 250, 82, 75);
  ctx.direction = 'ltr';

  // card version (رقم النسخة) under the photo
  ctx.fillStyle = '#6B7B74';
  ctx.direction = 'rtl';
  fit(`رقم النسخة: ${val(cust.id_card_version_ar)}`, 135, 228, 105, 11, false, 'right');
  ctx.direction = 'ltr';

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '22px DemoSansBold';
  ctx.textAlign = 'center';
  ctx.fillText('DEMO / SAMPLE — NOT A REAL ID', w / 2, h - 15);

  return c.toBuffer('image/png');
}

const AVATAR_PNG = renderAvatar();

// ---- routes ----
app.post('/api/v1/customer/login/', async (req, res, next) => {
  try {
    const { id_number, password } = req.body || {};
    if (!id_number || !password) {
      return res.status(400).json({ status: 'error', message: 'id_number and password are required' });
    }
    const customer = await db.verifyLogin(String(id_number).trim(), String(password));
    if (!customer) {
      return res.status(401).json({ status: 'error', message: 'Invalid id_number or password' });
    }
    if (customer.status !== 'active') {
      return res.status(403).json({ status: 'error', message: 'Account is not active' });
    }
    res.json({ status: 'success', token: await db.createToken(customer.id) });
  } catch (err) {
    next(err);
  }
});

// ---- admin routes: require header  X-Admin-Key: <ADMIN_KEY> ----
function requireAdmin(req, res, next) {
  if (!ADMIN_KEY) {
    return res.status(503).json({ status: 'error', message: 'ADMIN_KEY is not configured on the server' });
  }
  if (req.headers['x-admin-key'] !== ADMIN_KEY) {
    return res.status(403).json({ status: 'error', message: 'Invalid or missing X-Admin-Key' });
  }
  next();
}

// wraps an async admin handler: ValidationError -> its status, anything else -> 500
const adminHandler = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof db.ValidationError) {
      return res.status(err.status).json({ status: 'error', message: err.message });
    }
    next(err);
  }
};

// List: GET /api/v1/customer/?page=1&limit=20&q=sample&status=active
app.get('/api/v1/customer/', requireAdmin, adminHandler(async (req, res) => {
  const { customers, ...meta } = await db.listCustomers(req.query);
  const baseUrl = baseUrlOf(req);
  res.json({ status: 'success', ...meta, customers: customers.map((c) => db.toApi(c, baseUrl)) });
}));

// Create: body { "id_number": "DEMO1003", "password": "secret123", ...optional profile fields }
app.post('/api/v1/customer/register/', requireAdmin, adminHandler(async (req, res) => {
  const customer = await db.createCustomer(req.body || {});
  res.status(201).json({ status: 'success', customer: db.toApi(customer, baseUrlOf(req)) });
}));

// Update (partial): body { ...any profile fields, "password"?: "new" }
app.patch('/api/v1/customer/:id_number/', requireAdmin, adminHandler(async (req, res) => {
  const customer = await db.updateCustomer(req.params.id_number, req.body || {});
  res.json({ status: 'success', customer: db.toApi(customer, baseUrlOf(req)) });
}));

// Delete: removes the customer and all of their tokens
app.delete('/api/v1/customer/:id_number/', requireAdmin, adminHandler(async (req, res) => {
  const customer = await db.deleteCustomer(req.params.id_number);
  res.json({ status: 'success', message: `Customer ${customer.id_number} deleted` });
}));

app.get('/api/v1/customer/details/', requireToken, (req, res) => {
  res.json({ status: 'success', customer: db.toApi(req.customer, baseUrlOf(req)) });
});

app.get('/api/v1/customer/id-card/', requireToken, (req, res) => {
  const png = renderCard(db.toApi(req.customer, baseUrlOf(req)));
  res.set('Content-Type', 'image/png').set('Cache-Control', 'no-store').send(png);
});

app.get('/media/demo-avatar.png', (req, res) => {
  res.set('Content-Type', 'image/png').send(AVATAR_PNG);
});

app.get('/', (req, res) => res.json({ status: 'ok', name: 'Member Portal DEMO API' }));

app.use((req, res) => res.status(404).json({ status: 'error', message: 'Not found' }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ status: 'error', message: 'Internal server error' });
});

module.exports = app;
