import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

// Identity and car documents are stored outside the public /uploads folder and saved as "private:<file>".
// They are only reachable through a link signed for the owner or the admin, which expires after a while.
export const privateDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'private-uploads');
const PREFIX = 'private:';
const LINK_MINUTES = 15;

const signature = (name, exp) => crypto.createHmac('sha256', config.jwtSecret).update(`${name}.${exp}`).digest('hex');

export const privateRef = (file) => `${PREFIX}${file.filename}`;

// Signed link for a stored document; public files (seed samples, older uploads) come back unchanged.
export function signedFileUrl(ref) {
  if (!ref?.startsWith(PREFIX)) return ref;
  const name = ref.slice(PREFIX.length);
  const exp = Date.now() + LINK_MINUTES * 60000;
  return `/api/files/${name}?exp=${exp}&sig=${signature(name, exp)}`;
}

// The file path of a signed link, or null when the link is wrong or expired.
export function verifiedFilePath(name, exp, sig) {
  if (!/^[a-f0-9]{24}\.[a-z0-9]+$/.test(name || '') || !(Number(exp) > Date.now())) return null;
  const expected = Buffer.from(signature(name, exp));
  const given = Buffer.from(String(sig || ''));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  return path.join(privateDir, name);
}
