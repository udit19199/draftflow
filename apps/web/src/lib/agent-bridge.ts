'use client';

import { createAgent } from '@ui-sdk/react/agent';

type DraftflowAgent = ReturnType<typeof createAgent>;

declare global {
  interface Window {
    __draftflowAgent?: DraftflowAgent;
  }
}

let cachedAgent: DraftflowAgent | undefined;

export function ensureAgentBridge(): DraftflowAgent | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  if (!cachedAgent) {
    cachedAgent = createAgent();
    window.__draftflowAgent = cachedAgent;
  }
  return cachedAgent;
}
