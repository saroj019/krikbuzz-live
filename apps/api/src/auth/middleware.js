import { verifyToken } from './service.js';

function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

/**
 * requireAuth(): Enforces a valid Bearer JWT and attaches req.user.
 */
export function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Provide Bearer token.' });
  }

  try {
    const claims = verifyToken(token);
    req.user = {
      id: claims.sub,
      email: claims.email,
      name: claims.name,
      role: claims.role
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

/**
 * optionalAuth(): Attaches req.user if a valid Bearer token is present; otherwise continues.
 */
export function optionalAuth(req, _res, next) {
  const token = extractBearerToken(req);
  if (!token) return next();
  try {
    const claims = verifyToken(token);
    req.user = {
      id: claims.sub,
      email: claims.email,
      name: claims.name,
      role: claims.role
    };
  } catch {
    // Ignore invalid optional token
  }
  return next();
}

/**
 * requireRole(role): Server-side role authorization check (403 Forbidden on mismatch).
 */
export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.user.role !== role) {
      return res.status(403).json({ error: `Forbidden: requires ${role} role.` });
    }
    return next();
  };
}
