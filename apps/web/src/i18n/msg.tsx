'use client';

import { useT } from './client';
import type { MessageKey, Vars } from './translate';

/** One translated message, for components that also render on the server (such as the shared UI kit). */
export function Msg({ k, vars }: { k: MessageKey; vars?: Vars }) {
  return <>{useT()(k, vars)}</>;
}
