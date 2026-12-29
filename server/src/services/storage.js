import { v2 as cloudinary } from 'cloudinary';
import { config } from '../config.js';

// Where uploaded files live. With CLOUDINARY_URL set (Render), files go to Cloudinary, because the
// server's own disk is wiped on every restart there. Without it (development), they stay in the local
// uploads folders. Either way the database keeps the same references (/uploads/<file>, private:<file>),
// so moving files between the two never changes the data.
export const useCloud = Boolean(config.cloudinaryUrl);
if (useCloud) cloudinary.config({ secure: true, analytics: false });

const FOLDER = 'redrive';
const LINK_SECONDS = 60; // the Cloudinary link a signed /api/files link redirects to

// "abc123.pdf" -> Cloudinary id "redrive/private/abc123" and format "pdf". PDFs are stored as images,
// which Cloudinary accepts, so every file uses the same calls.
const parts = (name, isPrivate) => {
  const dot = name.lastIndexOf('.');
  return { publicId: `${FOLDER}/${isPrivate ? 'private' : 'public'}/${name.slice(0, dot)}`, format: name.slice(dot + 1) };
};

// Upload one file buffer under its generated name. Public files can be shown by anyone;
// private ones (type "private") can only be fetched through a signed, expiring download link.
export function uploadBuffer(buffer, name, isPrivate) {
  const { publicId } = parts(name, isPrivate);
  return new Promise((resolve, reject) => {
    cloudinary.uploader.upload_stream(
      { public_id: publicId, resource_type: 'image', type: isPrivate ? 'private' : 'upload', overwrite: false },
      (err, result) => (err ? reject(err) : resolve(result)),
    ).end(buffer);
  });
}

// Address of a public file (car photos, profile pictures).
export function publicFileUrl(name) {
  const { publicId, format } = parts(name, false);
  return cloudinary.url(publicId, { resource_type: 'image', format });
}

// Short-lived download link for a private document, handed out only after our own signed link was checked.
export function privateFileUrl(name) {
  const { publicId, format } = parts(name, true);
  return cloudinary.utils.private_download_url(publicId, format, {
    resource_type: 'image', type: 'private', attachment: false, expires_at: Math.floor(Date.now() / 1000) + LINK_SECONDS,
  });
}
