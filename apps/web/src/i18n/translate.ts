import type { Locale } from './config';
import { en } from './messages/en';

/** Plural forms of one message, chosen with Intl.PluralRules; `other` is always required. */
export type PluralForms = { zero?: string; one?: string; two?: string; few?: string; many?: string; other: string };
export type Messages = typeof en;

/** Every message's key, as dotted paths into the English dictionary ("home.hero.title"). */
type Paths<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string | PluralForms ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Paths<Messages>;

/** A translation may leave any message out: English is shown instead. */
export type Translation<T = Messages> = {
  [K in keyof T]?: T[K] extends string ? string : T[K] extends PluralForms ? PluralForms : Translation<T[K]>;
};

export type Vars = Record<string, string | number>;

export interface T {
  (key: MessageKey, vars?: Vars): string;
  /** Whether a string is a message key: validation rules return keys, other errors are already text. */
  has(key: string): boolean;
  /** Translates a key; anything else (a server's message) is returned as it is. */
  maybe(message: string | undefined): string | undefined;
  locale: Locale;
}

function lookup(dict: unknown, key: string): unknown {
  let node = dict;
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

const isPlural = (v: unknown): v is PluralForms => !!v && typeof v === 'object' && typeof (v as PluralForms).other === 'string';
const isMessage = (v: unknown) => typeof v === 'string' || isPlural(v);

export function createT(locale: Locale, dict: Translation): T {
  const plurals = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);
  const t = ((key: string, vars?: Vars) => {
    const own = lookup(dict, key);
    let value = isMessage(own) ? own : lookup(en, key);
    if (isPlural(value)) value = value[plurals.select(Number(vars?.count ?? 0))] ?? value.other;
    // A missing message shows nothing rather than its key; the type checker keeps English complete.
    if (typeof value !== 'string') return '';
    return vars ? value.replace(/\{(\w+)\}/g, (match, name: string) => {
      const v = vars[name];
      return v === undefined ? match : typeof v === 'number' ? numbers.format(v) : v;
    }) : value;
  }) as T;
  t.has = (key) => isMessage(lookup(en, key));
  t.maybe = (message) => (message !== undefined && t.has(message) ? t(message as MessageKey) : message);
  t.locale = locale;
  return t;
}
