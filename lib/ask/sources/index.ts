import 'server-only';
import { draftsSource } from './drafts';
import { gmailSource } from './gmail';
import { platformSource } from './platform';
import type { AskSource } from './types';

/** Every Ask source. A new connector is one file in this folder plus one line here (DECISIONS D45). */
export const SOURCES: readonly AskSource[] = [platformSource, gmailSource, draftsSource];
