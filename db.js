// PostgreSQL data layer: schema, DEMO seed data and customer/token queries.
//
// Connection:
//   DATABASE_URL (or POSTGRES_URL, as set by Vercel's Neon integration) -> that database.
//   Neither set, running locally -> an embedded PostgreSQL is started in ./.pgdata
//   (needs the dev dependency `embedded-postgres`; data survives restarts).
const crypto = require('crypto');
const path = require('path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

// ---------- columns ----------
// Exactly the 57 keys returned by GET /api/v1/customer/details/, in API order.
const API_KEYS = [
  'name_en', 'name_ar', 'id_number', 'date_of_birth', 'image',
  'place_of_birth_en', 'place_of_birth_ar', 'religion_en', 'religion_ar',
  'marital_status_en', 'marital_status_ar', 'blood_type_en', 'blood_type_ar',
  'nationality_en', 'nationality_ar', 'profession_en', 'profession_ar',
  'id_card_version_en', 'id_card_version_ar', 'id_issue_date', 'id_expiry_date',
  'place_of_issue_en', 'place_of_issue_ar',
  'passport_number_en', 'passport_number_ar', 'passport_type_en', 'passport_type_ar',
  'passport_issuing_date', 'passport_expiry_date', 'passport_issuing_city_en',
  'passport_issuing_city_ar', 'passport_status_en', 'passport_status_ar',
  'employer_name_en', 'employer_name_ar', 'employer_id', 'work_location_en', 'work_location_ar',
  'sponsor_name_en', 'sponsor_name_ar', 'sponsor_id_number', 'sponsorship_transfer_count',
  'work_permit_en', 'work_permit_ar',
  'biometrics_collected_en', 'biometrics_collected_ar', 'travel_status_en', 'travel_status_ar',
  'health_insurance_issuing_date', 'health_insurance_expiry_date',
  'hajj_status_en', 'hajj_status_ar', 'last_hajj_year',
  'uid', 'status', 'created_at', 'updated_at',
];

// Fields an admin may set (everything except timestamps).
const PROFILE_FIELDS = API_KEYS.filter((k) => k !== 'created_at' && k !== 'updated_at');
const TEXT_FIELDS = PROFILE_FIELDS.filter(
  (k) => !['id_number', 'uid', 'status', 'sponsorship_transfer_count'].includes(k)
);
const DATE_FIELDS = [
  'date_of_birth', 'id_issue_date', 'id_expiry_date', 'passport_issuing_date',
  'passport_expiry_date', 'health_insurance_issuing_date', 'health_insurance_expiry_date',
];
const TOKEN_TTL = '7 days';

// Column names below come only from the constant lists above (never from user input).
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS customers (
  id            BIGSERIAL PRIMARY KEY,
  id_number     TEXT NOT NULL UNIQUE,
  uid           TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  sponsorship_transfer_count INTEGER NOT NULL DEFAULT 0 CHECK (sponsorship_transfer_count >= 0),
${TEXT_FIELDS.map((k) => `  ${k} TEXT`).join(',\n')},
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tokens (
  token       TEXT PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tokens_customer_id_idx ON tokens (customer_id);
-- uploaded profile photos (JPEG), kept out of "customers" so normal queries stay small
CREATE TABLE IF NOT EXISTS photos (
  customer_id BIGINT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  data        BYTEA NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;
const PHOTO_PREFIX = '/media/photo/';
const DEFAULT_IMAGE = '/media/demo-avatar.png';

// ---------- connection (lazy, cached across serverless invocations) ----------
let pool = null;
let embedded = null;
let readyPromise = null;

async function startEmbedded() {
  let EmbeddedPostgres;
  try {
    EmbeddedPostgres = (await import('embedded-postgres')).default;
  } catch {
    throw new Error('DATABASE_URL is not set and embedded-postgres is not installed (run `npm install`).');
  }
  const port = Number(process.env.EMBEDDED_PG_PORT || 5434);
  const dataDir = path.join(__dirname, '.pgdata');
  embedded = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: true,
    // UTF8 like Neon/Supabase (Windows would otherwise default to WIN1252 and reject Arabic text)
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
  });
  const fs = require('fs');
  if (!fs.existsSync(path.join(dataDir, 'PG_VERSION'))) await embedded.initialise();
  await embedded.start();
  try {
    await embedded.createDatabase('member_portal_demo');
  } catch {
    /* already exists */
  }
  return `postgres://postgres:postgres@127.0.0.1:${port}/member_portal_demo`;
}

async function init() {
  let url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    if (process.env.VERCEL) throw new Error('DATABASE_URL is not set in the Vercel project settings.');
    console.log('DATABASE_URL not set -> starting embedded PostgreSQL in ./.pgdata ...');
    url = await startEmbedded();
  }
  pool = new Pool({
    connectionString: url,
    max: process.env.VERCEL ? 3 : 10,
    idleTimeoutMillis: 10_000,
  });
  await pool.query(SCHEMA_SQL);
  await seed();
  const { rows } = await pool.query('SELECT current_database() AS db, version() AS v');
  console.log(`PostgreSQL connected: ${rows[0].db} (${rows[0].v.split(' ').slice(0, 2).join(' ')})`);
}

/** Resolves once the pool is connected, the schema exists and demo data is seeded. */
function ready() {
  if (!readyPromise) {
    readyPromise = init().catch(async (err) => {
      readyPromise = null; // allow a retry on the next request
      if (pool) await pool.end().catch(() => {});
      pool = null;
      throw err;
    });
  }
  return readyPromise;
}

async function disconnectDB() {
  if (pool) await pool.end();
  if (embedded) await embedded.stop();
  pool = null;
  embedded = null;
  readyPromise = null;
}

// ---------- helpers ----------
class ValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const ymd = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d);
const normalizeId = (v) => String(v || '').trim().toUpperCase();

/** Row -> exact 57-key API object (no password hash, no internal id). */
function toApi(row, baseUrl) {
  const o = {};
  for (const k of API_KEYS) o[k] = row[k] ?? null;
  o.created_at = ymd(row.created_at);
  o.updated_at = ymd(row.updated_at);
  if (!o.image || o.image.startsWith('/')) o.image = baseUrl + (o.image || DEFAULT_IMAGE);
  return o;
}

/** Picks + validates allowed profile fields from a request body. */
function pickProfileInput(data) {
  const input = {};
  for (const key of PROFILE_FIELDS) {
    if (data[key] !== undefined && data[key] !== null && data[key] !== '') input[key] = data[key];
  }
  for (const key of TEXT_FIELDS) {
    if (input[key] !== undefined) input[key] = String(input[key]);
  }
  for (const key of DATE_FIELDS) {
    if (input[key] !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(input[key])) {
      throw new ValidationError(`${key} must be in YYYY-MM-DD format`);
    }
  }
  if (input.sponsorship_transfer_count !== undefined) {
    const n = Number(input.sponsorship_transfer_count);
    if (!Number.isInteger(n) || n < 0) {
      throw new ValidationError('sponsorship_transfer_count must be a non-negative integer');
    }
    input.sponsorship_transfer_count = n;
  }
  if (input.status !== undefined && !['active', 'inactive'].includes(input.status)) {
    throw new ValidationError('status must be "active" or "inactive"');
  }
  return input;
}

async function insertCustomer(fields) {
  const cols = Object.keys(fields);
  const sql = `INSERT INTO customers (${cols.join(', ')})
               VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})
               ON CONFLICT (id_number) DO NOTHING
               RETURNING *`;
  const { rows } = await pool.query(sql, cols.map((c) => fields[c]));
  return rows[0] || null; // null -> id_number already existed
}

// ---------- auth ----------
async function verifyLogin(idNumber, password) {
  await ready();
  const { rows } = await pool.query('SELECT * FROM customers WHERE id_number = $1', [normalizeId(idNumber)]);
  const c = rows[0];
  if (!c || !(await bcrypt.compare(password, c.password_hash))) return null;
  return c;
}

async function createToken(customerId) {
  await ready();
  const token = 'demo-' + crypto.randomBytes(24).toString('hex');
  await pool.query('INSERT INTO tokens (token, customer_id) VALUES ($1, $2)', [token, customerId]);
  await pool.query(`DELETE FROM tokens WHERE created_at < now() - interval '${TOKEN_TTL}'`);
  return token;
}

async function findCustomerByToken(token) {
  await ready();
  const { rows } = await pool.query(
    `SELECT c.* FROM tokens t JOIN customers c ON c.id = t.customer_id
     WHERE t.token = $1 AND t.created_at > now() - interval '${TOKEN_TTL}'`,
    [token]
  );
  return rows[0] || null;
}

// ---------- admin CRUD ----------
/** data: { id_number, password, ...any profile fields }. Missing fields get DEMO / Sample defaults. */
async function createCustomer(data) {
  await ready();
  const id_number = normalizeId(data.id_number);
  const password = String(data.password || '');
  if (!/^DEMO[A-Z0-9-]{1,30}$/.test(id_number)) {
    throw new ValidationError('id_number must start with "DEMO" (letters, digits, "-" only), e.g. DEMO1003');
  }
  if (password.length < 6) throw new ValidationError('password must be at least 6 characters');

  const input = pickProfileInput(data);
  const defaults = demoProfile(id_number.replace(/^DEMO-?/, ''), 'Sample Demo User', 'مستخدم تجريبي');
  const row = await insertCustomer({
    ...defaults,
    uid: 'demo-' + crypto.randomUUID(),
    ...input,
    id_number,
    password_hash: await bcrypt.hash(password, 10),
  });
  if (!row) throw new ValidationError(`Customer ${id_number} already exists`, 409);
  return row;
}

/**
 * Partial update. id_number and uid cannot be changed.
 * Changing the password or setting status "inactive" revokes all of the customer's tokens.
 */
async function updateCustomer(idNumber, data) {
  await ready();
  const id = normalizeId(idNumber);
  const { rows } = await pool.query('SELECT * FROM customers WHERE id_number = $1', [id]);
  const current = rows[0];
  if (!current) throw new ValidationError(`Customer ${id} not found`, 404);

  for (const locked of ['id_number', 'uid']) {
    if (data[locked] !== undefined && String(data[locked]) !== String(current[locked])) {
      throw new ValidationError(`${locked} cannot be changed`);
    }
  }
  const input = pickProfileInput(data);
  delete input.id_number;
  delete input.uid;

  let revokeTokens = input.status === 'inactive';
  if (data.password !== undefined) {
    const password = String(data.password);
    if (password.length < 6) throw new ValidationError('password must be at least 6 characters');
    input.password_hash = await bcrypt.hash(password, 10);
    revokeTokens = true;
  }
  const cols = Object.keys(input);
  if (!cols.length) throw new ValidationError('No valid fields to update');

  const sets = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
  const updated = await pool.query(
    `UPDATE customers SET ${sets}, updated_at = now() WHERE id = $${cols.length + 1} RETURNING *`,
    [...cols.map((c) => input[c]), current.id]
  );
  if (revokeTokens) await pool.query('DELETE FROM tokens WHERE customer_id = $1', [current.id]);
  return updated.rows[0];
}

/** Deletes the customer; their tokens go with them (ON DELETE CASCADE). */
async function deleteCustomer(idNumber) {
  await ready();
  const id = normalizeId(idNumber);
  const { rows } = await pool.query('DELETE FROM customers WHERE id_number = $1 RETURNING *', [id]);
  if (!rows[0]) throw new ValidationError(`Customer ${id} not found`, 404);
  return rows[0];
}

// ---------- photos ----------
/** Stores a JPEG for the customer and points their "image" at it (new ?v= so apps reload it). */
async function setPhoto(idNumber, jpeg) {
  await ready();
  const id = normalizeId(idNumber);
  const { rows } = await pool.query('SELECT id, uid FROM customers WHERE id_number = $1', [id]);
  const c = rows[0];
  if (!c) throw new ValidationError(`Customer ${id} not found`, 404);
  await pool.query(
    `INSERT INTO photos (customer_id, data) VALUES ($1, $2)
     ON CONFLICT (customer_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [c.id, jpeg]
  );
  const image = `${PHOTO_PREFIX}${encodeURIComponent(c.uid)}.jpg?v=${Date.now()}`;
  const updated = await pool.query(
    'UPDATE customers SET image = $1, updated_at = now() WHERE id = $2 RETURNING *',
    [image, c.id]
  );
  return updated.rows[0];
}

/** Deletes the uploaded photo and goes back to the default avatar. */
async function removePhoto(idNumber) {
  await ready();
  const id = normalizeId(idNumber);
  const { rows } = await pool.query('SELECT id FROM customers WHERE id_number = $1', [id]);
  if (!rows[0]) throw new ValidationError(`Customer ${id} not found`, 404);
  await pool.query('DELETE FROM photos WHERE customer_id = $1', [rows[0].id]);
  const updated = await pool.query(
    'UPDATE customers SET image = $1, updated_at = now() WHERE id = $2 RETURNING *',
    [DEFAULT_IMAGE, rows[0].id]
  );
  return updated.rows[0];
}

async function getPhotoByUid(uid) {
  await ready();
  const { rows } = await pool.query(
    'SELECT p.data FROM photos p JOIN customers c ON c.id = p.customer_id WHERE c.uid = $1',
    [uid]
  );
  return rows[0] ? rows[0].data : null;
}

/** The uploaded photo of a customer row, only while their "image" still points at it. */
async function getPhotoForCustomer(row) {
  await ready();
  if (!row || !String(row.image || '').startsWith(PHOTO_PREFIX)) return null;
  const { rows } = await pool.query('SELECT data FROM photos WHERE customer_id = $1', [row.id]);
  return rows[0] ? rows[0].data : null;
}

/** Paginated list. Options: page (1+), limit (1-100), q (search id_number/name), status. */
async function listCustomers({ page = 1, limit = 20, q, status } = {}) {
  await ready();
  page = Math.max(1, parseInt(page, 10) || 1);
  limit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

  const where = [];
  const params = [];
  if (status) {
    if (!['active', 'inactive'].includes(status)) {
      throw new ValidationError('status must be "active" or "inactive"');
    }
    params.push(status);
    where.push(`status = $${params.length}`);
  }
  if (q && String(q).trim()) {
    params.push('%' + String(q).trim().replace(/[\\%_]/g, '\\$&') + '%');
    const p = `$${params.length}`;
    where.push(`(id_number ILIKE ${p} OR name_en ILIKE ${p} OR name_ar ILIKE ${p})`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [count, list] = await Promise.all([
    pool.query(`SELECT count(*)::int AS n FROM customers ${whereSql}`, params),
    pool.query(
      `SELECT * FROM customers ${whereSql} ORDER BY created_at, id
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit]
    ),
  ]);
  const total = count.rows[0].n;
  return { total, page, limit, pages: Math.ceil(total / limit), customers: list.rows };
}

// ---------- seed ----------
function demoProfile(n, name_en, name_ar, extra = {}) {
  const pad = typeof n === 'number' ? String(n).padStart(4, '0') : String(n);
  return {
    name_en, name_ar,
    id_number: typeof n === 'number' ? `DEMO${1000 + n}` : `DEMO${n}`,
    date_of_birth: '1990-01-01',
    image: DEFAULT_IMAGE,
    place_of_birth_en: 'Sample City', place_of_birth_ar: 'مدينة تجريبية',
    religion_en: 'Sample', religion_ar: 'تجريبي',
    marital_status_en: 'Single', marital_status_ar: 'أعزب',
    blood_type_en: 'O+', blood_type_ar: 'O+',
    nationality_en: 'Sampleland', nationality_ar: 'بلد تجريبي',
    profession_en: 'Demo Engineer', profession_ar: 'مهندس تجريبي',
    id_card_version_en: 'DEMO-V1', id_card_version_ar: 'DEMO-V1',
    id_issue_date: '2025-01-01', id_expiry_date: '2030-01-01',
    place_of_issue_en: 'Demo Office', place_of_issue_ar: 'مكتب تجريبي',
    passport_number_en: `DEMO-P${pad}`, passport_number_ar: `DEMO-P${pad}`,
    passport_type_en: 'Sample', passport_type_ar: 'تجريبي',
    passport_issuing_date: '2024-01-01', passport_expiry_date: '2034-01-01',
    passport_issuing_city_en: 'Sample City', passport_issuing_city_ar: 'مدينة تجريبية',
    passport_status_en: 'Valid (Demo)', passport_status_ar: 'ساري (تجريبي)',
    employer_name_en: 'Sample Company Ltd.', employer_name_ar: 'شركة تجريبية',
    employer_id: `DEMO-EMP-${pad}`,
    work_location_en: 'Sample City', work_location_ar: 'مدينة تجريبية',
    sponsor_name_en: 'Sample Sponsor', sponsor_name_ar: 'كفيل تجريبي',
    sponsor_id_number: `DEMO-SP-${pad}`,
    sponsorship_transfer_count: 0,
    work_permit_en: `DEMO-WP-${pad}`, work_permit_ar: `DEMO-WP-${pad}`,
    biometrics_collected_en: 'Yes (Demo)', biometrics_collected_ar: 'نعم (تجريبي)',
    travel_status_en: 'Inside (Demo)', travel_status_ar: 'بالداخل (تجريبي)',
    health_insurance_issuing_date: '2025-01-01', health_insurance_expiry_date: '2026-12-31',
    hajj_status_en: 'Not Performed (Demo)', hajj_status_ar: 'لم يؤد (تجريبي)',
    last_hajj_year: 'N/A',
    uid: `demo-uid-${pad}`,
    status: 'active',
    ...extra,
  };
}

const SEED = [
  { password: 'password123', ...demoProfile(1, 'Sample Demo User', 'مستخدم تجريبي') },
  {
    password: 'password123',
    ...demoProfile(2, 'Second Sample User', 'مستخدم تجريبي ثان', {
      date_of_birth: '1985-06-15',
      marital_status_en: 'Married', marital_status_ar: 'متزوج',
      blood_type_en: 'A+', blood_type_ar: 'A+',
      profession_en: 'Demo Accountant', profession_ar: 'محاسب تجريبي',
    }),
  },
];

/** Inserts the demo customers only if they do not exist yet (safe to run on every cold start). */
async function seed() {
  const { rows } = await pool.query('SELECT id_number FROM customers WHERE id_number = ANY($1)', [
    SEED.map((s) => s.id_number),
  ]);
  const existing = new Set(rows.map((r) => r.id_number));
  for (const { password, ...profile } of SEED) {
    if (existing.has(profile.id_number)) continue;
    const row = await insertCustomer({ ...profile, password_hash: await bcrypt.hash(password, 10) });
    if (row) console.log(`Seeded demo customer ${profile.id_number} / ${password}`);
  }
}

module.exports = {
  ready, disconnectDB,
  toApi, createToken, findCustomerByToken, verifyLogin,
  createCustomer, updateCustomer, deleteCustomer, listCustomers, ValidationError,
  setPhoto, removePhoto, getPhotoByUid, getPhotoForCustomer,
};
