import { config } from '../config.js';
import type { AIProvider } from './types.js';
import { noneProvider } from './none.js';
import { anthropicProvider, openaiProvider } from './http.js';

let override: AIProvider | null = null;
// usado nos testes para simular um provedor
export function setAIProvider(p: AIProvider | null) { override = p; }

export function ai(): AIProvider {
  if (override) return override;
  if (config.AI_PROVIDER === 'anthropic' && config.ANTHROPIC_API_KEY) return anthropicProvider();
  if (config.AI_PROVIDER === 'openai' && config.OPENAI_API_KEY) return openaiProvider();
  return noneProvider;
}
export * from './types.js';
