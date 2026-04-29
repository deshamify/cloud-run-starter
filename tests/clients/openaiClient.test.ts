import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { createOpenAIClient } from '../../src/clients/openaiClient.js';
import type { AppLogger } from '../../src/logger.js';

const hasCredentials =
  Boolean(process.env.OPENAI_API_KEY) && Boolean(process.env.OPENAI_VECTOR_STORE_ID);

const logger = Object.assign(pino({ level: 'silent' }), {
  event: () => {},
}) as AppLogger;

describe.skipIf(!hasCredentials)('openaiClient', () => {
  it(
    'search returns a non-empty string',
    { timeout: 30_000 },
    async () => {
      const client = createOpenAIClient({ logger });
      const result = await client.search(
        'Answer based on the provided documents.',
        'What is this document about?',
      );
      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(0);
    },
  );
});
