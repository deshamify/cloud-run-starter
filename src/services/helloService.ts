import type { ExampleClient } from '../clients/exampleClient.js';

export interface HelloGreeting {
  greeting: string;
  fact: string;
}

export interface HelloServiceDeps {
  exampleClient: ExampleClient;
}

export async function greet(deps: HelloServiceDeps, name: string): Promise<HelloGreeting> {
  const trimmed = name.trim();
  const safeName = trimmed.length > 0 ? trimmed : 'world';

  const factResult = await deps.exampleClient.randomFact();

  return {
    greeting: `Hello, ${safeName}!`,
    fact: factResult.fact,
  };
}
