// One-off move of the uploaded files that the database uses (users, cars, reports) to Cloudinary,
// under the same names, so the references already in the database keep working on Render.
// Run once from server/ with MONGO_URI and CLOUDINARY_URL in .env:  npm run upload-to-cloud
// Files already on Cloudinary are left as they are, so running it again is safe. Files in the folders
// that nothing points to (left over from tests) are skipped. The demo photos (uploads/seed) and the
// sample document are part of the code and need no upload.
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { config } from './config.js';
import { privateDir } from './services/files.js';
import { uploadDir } from './middleware/upload.js';
import { useCloud, uploadBuffer } from './services/storage.js';

if (!useCloud || !config.mongoUri) {
  console.error('Set CLOUDINARY_URL and MONGO_URI in server/.env');
  process.exit(1);
}

await mongoose.connect(config.mongoUri);
const db = mongoose.connection.db;
const refs = new Set();
const add = (v) => { if (typeof v === 'string' && /^(\/uploads\/|private:)[a-f0-9]{24}\.\w+$/.test(v)) refs.add(v); };
for (const u of await db.collection('users').find({}, { projection: { profileImage: 1, documents: 1 } }).toArray()) {
  add(u.profileImage); (u.documents || []).forEach((d) => add(d.url));
}
for (const c of await db.collection('cars').find({}, { projection: { photos: 1, documents: 1 } }).toArray()) {
  (c.photos || []).forEach(add); (c.documents || []).forEach((d) => add(d.url));
}
for (const r of await db.collection('reports').find({}, { projection: { images: 1 } }).toArray()) (r.images || []).forEach(add);
await mongoose.disconnect();

let done = 0;
const problems = [];
for (const ref of refs) {
  const isPrivate = ref.startsWith('private:');
  const name = ref.replace(/^(\/uploads\/|private:)/, '');
  const file = path.join(isPrivate ? privateDir : uploadDir, name);
  if (!fs.existsSync(file)) { problems.push(`${name}: not in the local folder`); continue; }
  try {
    await uploadBuffer(fs.readFileSync(file), name, isPrivate);
    done += 1;
  } catch (err) {
    problems.push(`${name}: ${err.message}`);
  }
}
problems.forEach((p) => console.error(p));
console.log(`${done} of ${refs.size} files the database uses are on Cloudinary`);
process.exit(problems.length ? 1 : 0);
