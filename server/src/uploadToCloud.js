// One-off move of the files uploaded so far (server/uploads and server/private-uploads) to Cloudinary,
// under the same names, so the references already in the database keep working on Render.
// Run once from server/ with CLOUDINARY_URL in .env:  npm run upload-to-cloud
// Files already on Cloudinary are left as they are, so running it again is safe.
// The demo photos (uploads/seed) and the sample document are part of the code and need no upload.
import fs from 'node:fs';
import path from 'node:path';
import { privateDir } from './services/files.js';
import { uploadDir } from './middleware/upload.js';
import { useCloud, uploadBuffer } from './services/storage.js';

if (!useCloud) {
  console.error('CLOUDINARY_URL is not set in server/.env');
  process.exit(1);
}

const NAME = /^[a-f0-9]{24}\.(jpe?g|png|webp|pdf)$/;
const list = (dir, isPrivate) => (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
  .filter((f) => NAME.test(f)).map((f) => ({ file: path.join(dir, f), name: f, isPrivate }));
const files = [...list(uploadDir, false), ...list(privateDir, true)];

let done = 0;
let failed = 0;
for (const f of files) {
  try {
    await uploadBuffer(fs.readFileSync(f.file), f.name, f.isPrivate);
    done += 1;
  } catch (err) {
    failed += 1;
    console.error(`${f.isPrivate ? 'private' : 'public'} ${f.name}: ${err.message}`);
  }
}
console.log(`${done} of ${files.length} files on Cloudinary${failed ? `, ${failed} failed` : ''}`);
process.exit(failed ? 1 : 0);
