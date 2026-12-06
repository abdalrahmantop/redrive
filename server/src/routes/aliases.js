import jwt from 'jsonwebtoken';
import { config } from '../config.js';

// Endpoint names from the project report (chapter 4, REST API). Each one is rewritten to the route that
// implements it, before the routers run, so both names work and share the same checks and role rules.
const ID = '([0-9a-fA-F]{24}|me)';
const ALIASES = [
  ['POST', /^\/api\/auth\/verify-otp$/, 'POST', () => '/api/auth/verify-phone'],
  ['GET', new RegExp(`^/api/users/${ID}$`), 'GET', () => '/api/auth/me', { own: true }],
  ['PUT', new RegExp(`^/api/users/${ID}$`), 'PATCH', () => '/api/auth/me', { own: true }],
  ['POST', new RegExp(`^/api/users/${ID}/documents$`), 'POST', () => '/api/auth/documents', { own: true }],
  ['PUT', new RegExp(`^/api/cars/${ID}$`), 'PATCH', (m) => `/api/cars/${m[1]}`],
  ['POST', /^\/api\/cars\/price-estimate$/, 'POST', () => '/api/cars/estimate-price'],
  ['POST', new RegExp(`^/api/favorites/${ID}$`), 'POST', (m) => `/api/cars/${m[1]}/favorite`, { body: { favorite: true } }],
  ['DELETE', new RegExp(`^/api/favorites/${ID}$`), 'POST', (m) => `/api/cars/${m[1]}/favorite`, { body: { favorite: false } }],
  ['PUT', new RegExp(`^/api/rentals/${ID}/(accept|reject|cancel|pickup|return)$`), 'POST', (m) => `/api/rentals/${m[1]}/${m[2]}`],
  ['POST', /^\/api\/payments$/, 'POST', () => '/api/rentals/payment-intent'],
  ['POST', /^\/api\/reviews$/, 'POST', (m, req) => `/api/rentals/${encodeURIComponent(String(req.body?.rentalId || 'missing'))}/review`],
  ['GET', /^\/api\/company\/financial-reports$/, 'GET', () => '/api/company/finance'],
  ['GET', /^\/api\/admin\/users\/pending$/, 'GET', () => '/api/admin/verifications'],
  ['PUT', new RegExp(`^/api/admin/users/${ID}/verify$`), 'POST', (m) => `/api/admin/verifications/${m[1]}`],
  ['PUT', new RegExp(`^/api/admin/users/${ID}/block$`), 'POST', (m) => `/api/admin/users/${m[1]}/block`],
  ['GET', /^\/api\/admin\/cars\/pending$/, 'GET', () => '/api/admin/cars'],
  ['PUT', new RegExp(`^/api/admin/cars/${ID}/review$`), 'POST', (m) => `/api/admin/cars/${m[1]}`],
  ['PUT', new RegExp(`^/api/admin/reports/${ID}$`), 'POST', (m) => `/api/admin/reports/${m[1]}/resolve`],
  ['POST', /^\/api\/chatbot\/message$/, 'POST', () => '/api/chat'],
];

// /api/users/:id maps to the signed-in user's own account: another id is refused.
function tokenUserId(req) {
  try { return jwt.verify(String(req.headers.authorization || '').replace(/^Bearer /, ''), config.jwtSecret).id; } catch { return null; }
}

export function reportAliases(req, res, next) {
  const [path, query = ''] = req.url.split('?');
  for (const [method, re, toMethod, to, opts = {}] of ALIASES) {
    const m = req.method === method && path.match(re);
    if (!m) continue; // eslint-disable-line no-continue
    if (opts.own && m[1] !== 'me' && String(tokenUserId(req)) !== m[1]) return res.status(403).json({ message: 'مش مسموح' });
    if (opts.body) req.body = { ...(req.body || {}), ...opts.body };
    req.method = toMethod;
    req.url = to(m, req) + (query ? `?${query}` : '');
    break;
  }
  return next();
}
