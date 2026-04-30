import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { HttpError } from '../types/http.js';

// Routes that skip auth. Extend this set when new public routes are needed.
const OPEN_PATHS = new Set(['/health']);

export function auth(req: Request, _res: Response, next: NextFunction): void {
  if (OPEN_PATHS.has(req.path)) {
    next();
    return;
  }

  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new HttpError(401, 'Unauthorized');
  }

  const token = header.slice(7);
  const tokenBuf = Buffer.from(token);
  const valid = config.API_KEYS.some((key) => {
    const keyBuf = Buffer.from(key);
    return keyBuf.length === tokenBuf.length && timingSafeEqual(keyBuf, tokenBuf);
  });

  if (!valid) {
    throw new HttpError(401, 'Unauthorized');
  }

  next();
}
