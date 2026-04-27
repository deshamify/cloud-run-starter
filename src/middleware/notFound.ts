import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../types/http.js';

export function notFound(req: Request, _res: Response, next: NextFunction): void {
  next(new HttpError(404, `Route not found: ${req.method} ${req.originalUrl ?? req.url}`));
}
