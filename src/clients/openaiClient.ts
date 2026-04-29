import OpenAI, { AuthenticationError, OpenAIError, RateLimitError } from 'openai';
import { config } from '../config.js';
import type { AppLogger } from '../logger.js';
import { HttpError } from '../types/http.js';

export interface OpenAIClient {
  search(instructions: string, input: string): Promise<string>;
}

export interface OpenAIClientOptions {
  logger: AppLogger;
}

export function createOpenAIClient(opts: OpenAIClientOptions): OpenAIClient {
  const openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });

  return {
    async search(instructions: string, input: string): Promise<string> {
      opts.logger.event('external_api.openai.request', {
        model: config.OPENAI_MODEL,
        vector_store_id: config.OPENAI_VECTOR_STORE_ID,
      });

      try {
        const response = await openai.responses.create({
          model: config.OPENAI_MODEL,
          instructions,
          input,
          tools: [
            {
              type: 'file_search' as const,
              vector_store_ids: [config.OPENAI_VECTOR_STORE_ID],
            },
          ],
        });

        opts.logger.event('external_api.openai.response', {
          model: config.OPENAI_MODEL,
        });

        return response.output_text;
      } catch (err) {
        if (err instanceof AuthenticationError) {
          opts.logger.error({ err }, 'openai authentication error — check OPENAI_API_KEY');
          throw new HttpError(500, 'Internal server error');
        }
        if (err instanceof RateLimitError) {
          opts.logger.warn({ err }, 'openai rate limit exceeded');
          throw new HttpError(429, 'Too many requests');
        }
        if (err instanceof OpenAIError) {
          opts.logger.error({ err }, 'openai upstream error');
          throw new HttpError(502, 'Upstream error');
        }
        throw err;
      }
    },
  };
}
