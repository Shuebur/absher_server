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
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const db = require('./db');

// On Vercel there is no default admin key: it must be set in the project settings.
const ADMIN_KEY = process.env.ADMIN_KEY || (process.env.VERCEL ? null : 'demo-admin-key');

// Card PNG (fixed background image + per-user values). Also registers the bundled fonts.
const { renderCard } = require('./card');

const app = express();
app.set('trust proxy', true); // correct https:// in image URLs behind Vercel / Nginx
app.use(cors());
// 6 MB: room for a base64 photo upload (Vercel itself caps request bodies at 4.5 MB)
app.use(express.json({ limit: '6mb' }));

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

// Photo upload: body { "image_base64": "<base64 or data: URL of a JPEG/PNG/WebP>" }
// The server checks it is a real image, scales it to max 600 px and stores it as JPEG.
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
app.put('/api/v1/customer/:id_number/photo/', requireAdmin, adminHandler(async (req, res) => {
  const raw = String((req.body || {}).image_base64 || '').replace(/^data:[^,]*,/, '');
  if (!raw) throw new db.ValidationError('image_base64 is required');
  const input = Buffer.from(raw, 'base64');
  if (!input.length) throw new db.ValidationError('image_base64 is not valid base64');
  if (input.length > MAX_PHOTO_BYTES) throw new db.ValidationError('Photo is too large (max 4 MB)', 413);

  let img;
  try {
    img = await loadImage(input);
  } catch {
    throw new db.ValidationError('File is not a supported image (use JPEG, PNG or WebP)');
  }
  const scale = Math.min(1, 600 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF'; // flatten transparent PNGs
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const jpeg = await canvas.encode('jpeg', 85);

  const customer = await db.setPhoto(req.params.id_number, jpeg);
  res.json({ status: 'success', customer: db.toApi(customer, baseUrlOf(req)) });
}));

// Photo delete: back to the default avatar
app.delete('/api/v1/customer/:id_number/photo/', requireAdmin, adminHandler(async (req, res) => {
  const customer = await db.removePhoto(req.params.id_number);
  res.json({ status: 'success', customer: db.toApi(customer, baseUrlOf(req)) });
}));

app.get('/api/v1/customer/details/', requireToken, (req, res) => {
  res.json({ status: 'success', customer: db.toApi(req.customer, baseUrlOf(req)) });
});

app.get('/api/v1/customer/id-card/', requireToken, async (req, res, next) => {
  try {
    const photo = await db.getPhotoForCustomer(req.customer);
    const png = await renderCard(db.toApi(req.customer, baseUrlOf(req)), photo);
    res.set('Content-Type', 'image/png').set('Cache-Control', 'no-store').send(png);
  } catch (err) {
    next(err);
  }
});

// Uploaded photos: public like the default avatar, so Image.network works without a token.
// The file name is the customer's random uid (not the ID number), and the URL carries ?v=<time>.
app.get('/media/photo/:file', async (req, res, next) => {
  try {
    const uid = req.params.file.replace(/.jpg$/i, '');
    const data = await db.getPhotoByUid(uid);
    if (!data) return res.status(404).json({ status: 'error', message: 'Not found' });
    res.set('Content-Type', 'image/jpeg').set('Cache-Control', 'public, max-age=31536000, immutable').send(data);
  } catch (err) {
    next(err);
  }
});

app.get('/media/demo-avatar.png', (req, res) => {
  res.set('Content-Type', 'image/png').send(AVATAR_PNG);
});

app.get('/', (req, res) => res.json({ status: 'ok', name: 'Member Portal DEMO API' }));

app.use((req, res) => res.status(404).json({ status: 'error', message: 'Not found' }));

app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ status: 'error', message: 'Request body is too large' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ status: 'error', message: 'Body is not valid JSON' });
  }
  console.error(err);
  res.status(500).json({ status: 'error', message: 'Internal server error' });
});

module.exports = app;
