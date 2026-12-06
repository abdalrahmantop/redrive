import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { privateDir } from '../services/files.js';

export const uploadDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'uploads');

fs.mkdirSync(privateDir, { recursive: true });

const filename = (req, file, cb) => cb(null, `${crypto.randomBytes(12).toString('hex')}${path.extname(file.originalname).toLowerCase()}`);
const limits = { fileSize: 5 * 1024 * 1024 };
const fileFilter = (req, file, cb) => cb(null, /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.mimetype));

// Public files: car photos and profile pictures, served from /uploads.
export const upload = multer({ storage: multer.diskStorage({ destination: uploadDir, filename }), limits, fileFilter });

// Documents: identity papers and car papers, only reachable through signed links (services/files.js).
export const uploadPrivate = multer({ storage: multer.diskStorage({ destination: privateDir, filename }), limits, fileFilter });

// Car form: photos are public, the vehicle license is private.
export const carUpload = multer({
  storage: multer.diskStorage({ destination: (req, file, cb) => cb(null, file.fieldname === 'photos' ? uploadDir : privateDir), filename }),
  limits,
  fileFilter: (req, file, cb) => cb(null, file.fieldname === 'photos' ? /^image\/(jpeg|png|webp)$/.test(file.mimetype) : /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.mimetype)),
}).fields([{ name: 'photos', maxCount: 12 }, { name: 'registration', maxCount: 1 }]);

export const fileUrl = (file) => `/uploads/${file.filename}`;
