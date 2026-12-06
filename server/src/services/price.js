import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Linear regression model trained in Python (ml/train_price_model.py, SR-18.1).
// The coefficients are exported to price_model.json and evaluated here; the file is re-read when it changes.
const modelPath = process.env.PRICE_MODEL_PATH
  || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'ml', 'price_model.json');

export const PRICE_FEATURES = { categorical: ['brand', 'model', 'fuel', 'transmission', 'city'], numeric: ['year', 'seats'] };
// Same normalization as the training script: lower case, single spaces.
export const normalizeValue = (v) => String(v ?? '').toLowerCase().trim().replace(/\s+/g, ' ');

let cache = { mtime: 0, model: null };
function loadModel() {
  try {
    const { mtimeMs } = fs.statSync(modelPath);
    if (mtimeMs !== cache.mtime) {
      const m = JSON.parse(fs.readFileSync(modelPath, 'utf8'));
      if (!Number.isFinite(m.intercept) || typeof m.numeric !== 'object' || typeof m.categorical !== 'object') throw new Error('bad model file');
      cache = { mtime: mtimeMs, model: m };
    }
    return cache.model;
  } catch (e) {
    console.error('[price] model unavailable:', e.message);
    cache = { mtime: 0, model: null };
    return null;
  }
}

// Suggested daily price, or null when the model is unavailable (the company then types the price itself).
export function estimatePrice(input) {
  const m = loadModel();
  if (!m) return null;
  let y = m.intercept;
  for (const [feature, coef] of Object.entries(m.numeric)) y += coef * Number(input[feature] || 0);
  for (const [feature, values] of Object.entries(m.categorical)) y += values[normalizeValue(input[feature])] || 0;
  if (!Number.isFinite(y)) return null;
  return { price: Math.max(m.minPrice || 1, Math.round(y / 5) * 5) };
}
