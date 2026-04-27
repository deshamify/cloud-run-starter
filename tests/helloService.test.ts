import { describe, expect, it, vi } from 'vitest';
import type { ExampleClient } from '../src/clients/exampleClient.js';
import { greet } from '../src/services/helloService.js';

function makeFakeClient(fact = 'Cats sleep 70% of their lives.'): ExampleClient {
  return {
    randomFact: vi.fn().mockResolvedValue({ fact, length: fact.length }),
  };
}

describe('helloService.greet', () => {
  it('returns a greeting with the name and a fact', async () => {
    const exampleClient = makeFakeClient('Cats have five toes on their front paws.');

    const result = await greet({ exampleClient }, 'Sitar');

    expect(result.greeting).toBe('Hello, Sitar!');
    expect(result.fact).toBe('Cats have five toes on their front paws.');
    expect(exampleClient.randomFact).toHaveBeenCalledTimes(1);
  });

  it('falls back to "world" when the name is empty or whitespace', async () => {
    const exampleClient = makeFakeClient();

    const empty = await greet({ exampleClient }, '');
    const whitespace = await greet({ exampleClient }, '   ');

    expect(empty.greeting).toBe('Hello, world!');
    expect(whitespace.greeting).toBe('Hello, world!');
  });

  it('propagates client errors to the caller', async () => {
    const failingClient: ExampleClient = {
      randomFact: vi.fn().mockRejectedValue(new Error('upstream down')),
    };

    await expect(greet({ exampleClient: failingClient }, 'Sitar')).rejects.toThrow('upstream down');
  });
});
