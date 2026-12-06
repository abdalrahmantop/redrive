import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { config, rules } from '../config.js';

export function signToken(user) {
  return jwt.sign({ id: user._id, role: user.role }, config.jwtSecret, { expiresIn: `${rules.sessionHours}h` });
}

export async function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'لازم تسجّل دخول' });
  try {
    const { id } = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(id);
    if (!user || ['blocked', 'deleted'].includes(user.status)) return res.status(401).json({ message: 'الحساب غير متاح' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: 'انتهت الجلسة، سجّل دخول من جديد' });
  }
}

// Public routes: a valid token adds the user; a missing, expired or invalid token means a guest,
// so an old session never breaks the search, car pages or the assistant.
export async function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    try {
      const { id } = jwt.verify(header.slice(7), config.jwtSecret);
      const user = await User.findById(id);
      if (user && !['blocked', 'deleted'].includes(user.status)) req.user = user;
    } catch { /* treated as a guest */ }
  }
  next();
}

export const requireRole = (...roles) => (req, res, next) => (
  roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'ما عندك صلاحية' })
);

export function requireVerified(req, res, next) {
  if (req.user.status !== 'verified') {
    return res.status(403).json({ message: 'حسابك لسا مش موثّق من الإدارة' });
  }
  next();
}
