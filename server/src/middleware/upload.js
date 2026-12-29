import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { privateDir } from '../services/files.js';
import { useCloud, uploadBuffer } from '../services/storage.js';

export const uploadDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'uploads');

fs.mkdirSync(privateDir, { recursive: true });

const newName = (file) => `${crypto.randomBytes(12).toString('hex')}${path.extname(file.originalname).toLowerCase()}`;
const filename = (req, file, cb) => cb(null, newName(file));
const limits = { fileSize: 5 * 1024 * 1024 };
const images = /^image\/(jpeg|png|webp)$/;
const imagesOrPdf = /^(image\/(jpeg|png|webp)|application\/pdf)$/;

// Local folders in development; in memory when files go on to Cloudinary (services/storage.js).
const storage = (destination) => (useCloud ? multer.memoryStorage() : multer.diskStorage({ destination, filename }));

// After multer: send each file to Cloudinary under a generated name. The routes then read file.filename
// as they do for local files, so they don't need to know where the file went.
const toCloud = (isPrivate) => async (req, res, next) => {
  if (!useCloud) return next();
  const files = req.file ? [req.file] : Array.isArray(req.files) ? req.files : Object.values(req.files || {}).flat();
  try {
    await Promise.all(files.map(async (file) => {
      file.filename = newName(file);
      await uploadBuffer(file.buffer, file.filename, isPrivate(file));
      file.buffer = undefined;
    }));
    next();
  } catch (err) {
    console.error('[upload] cloudinary:', err.message);
    next(Object.assign(new Error('ما قدرنا نحفظ الملف، جرّب كمان مرة'), { status: 502 }));
  }
};

// multer's single/array/fields, each followed by the Cloudinary step (Express runs the pair in order).
const withStorage = (m, isPrivate) => ({
  single: (name) => [m.single(name), toCloud(isPrivate)],
  array: (name, max) => [m.array(name, max), toCloud(isPrivate)],
  fields: (list) => [m.fields(list), toCloud(isPrivate)],
});

// Public files: car photos and profile pictures, served from /uploads.
export const upload = withStorage(multer({ storage: storage(uploadDir), limits, fileFilter: (req, file, cb) => cb(null, imagesOrPdf.test(file.mimetype)) }), () => false);

// Documents: identity papers and car papers, only reachable through signed links (services/files.js).
export const uploadPrivate = withStorage(multer({ storage: storage(privateDir), limits, fileFilter: (req, file, cb) => cb(null, imagesOrPdf.test(file.mimetype)) }), () => true);

// Car form: photos are public, the vehicle license is private.
const isPhoto = (file) => file.fieldname === 'photos';
export const carUpload = withStorage(multer({
  storage: useCloud ? multer.memoryStorage() : multer.diskStorage({ destination: (req, file, cb) => cb(null, isPhoto(file) ? uploadDir : privateDir), filename }),
  limits,
  fileFilter: (req, file, cb) => cb(null, (isPhoto(file) ? images : imagesOrPdf).test(file.mimetype)),
}), (file) => !isPhoto(file)).fields([{ name: 'photos', maxCount: 12 }, { name: 'registration', maxCount: 1 }]);

export const fileUrl = (file) => `/uploads/${file.filename}`;
