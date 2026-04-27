import type { AppLogger } from '../logger.js';
import { HttpError } from '../types/http.js';

export interface ExampleClientFact {
  fact: string;
  length: number;
}

export interface ExampleClient {
  randomFact(): Promise<ExampleClientFact>;
}

export interface ExampleClientOptions {
  logger: AppLogger;
  fetch?: typeof globalThis.fetch;
  baseUrl?: string;
}

export function createExampleClient(opts: ExampleClientOptions): ExampleClient {
  const fetchImpl = opts.fetch ?? globalThis.fetch;
  const baseUrl = opts.baseUrl ?? 'https://catfact.ninja';

  return {
    async randomFact(): Promise<ExampleClientFact> {
      const url = `${baseUrl}/fact`;
      opts.logger.event('external_api.example.request', { url });

      let response: Response;
      try {
        response = await fetchImpl(url, { headers: { accept: 'application/json' } });
      } catch (cause) {
        opts.logger.event('external_api.example.error', {
          url,
          error_message: cause instanceof Error ? cause.message : String(cause),
        });
        throw new HttpError(502, 'Upstream example API request failed', { cause });
      }

      if (!response.ok) {
        opts.logger.event('external_api.example.non_ok', { url, status: response.status });
        throw new HttpError(502, `Upstream example API returned ${response.status}`);
      }

      const body = (await response.json()) as ExampleClientFact;
      opts.logger.event('external_api.example.response', {
        url,
        status: response.status,
        length: body.length,
      });
      return body;
    },
  };
}
