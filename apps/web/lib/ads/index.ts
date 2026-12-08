import { gptProvider } from './gpt-provider.ts';
import { mockProvider } from './mock-provider.ts';
import type { AdProvider } from './types.ts';

export const AD_PROVIDER_NAME = process.env.NEXT_PUBLIC_AD_PROVIDER === 'gpt' ? 'gpt' : 'mock';

export function getAdProvider(): AdProvider {
  return AD_PROVIDER_NAME === 'gpt' ? gptProvider : mockProvider;
}

export * from './types.ts';
