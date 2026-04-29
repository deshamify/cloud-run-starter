import type { AppLogger } from '../logger.js';

export interface OpenAIClient {
  search(instructions: string, input: string): Promise<string>;
}

export interface OpenAIClientOptions {
  logger: AppLogger;
}

export function createOpenAIClient(_opts: OpenAIClientOptions): OpenAIClient {
  return {
    async search(_instructions: string, _input: string): Promise<string> {
      throw new Error('Not implemented');
    },
  };
}
