export class HttpError extends Error {
  readonly status: number;
  readonly expose: boolean;

  constructor(status: number, message: string, options?: { expose?: boolean; cause?: unknown }) {
    super(message, { cause: options?.cause });
    this.name = 'HttpError';
    this.status = status;
    this.expose = options?.expose ?? status < 500;
  }
}

export function isHttpError(err: unknown): err is HttpError {
  return err instanceof HttpError;
}
