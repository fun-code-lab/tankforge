import { en } from './en';
import { es } from './es';

export type MessageKey = keyof typeof en;
export type Language = 'en' | 'es';

type ParamNames<S extends string> = S extends `${string}{${infer P}}${infer R}`
  ? P | ParamNames<R>
  : never;
type ParamsOf<K extends MessageKey> = Record<
  ParamNames<(typeof en)[K]>,
  string | number
>;

export const LANGUAGES: readonly Language[] = ['en', 'es'];

const catalogs: Readonly<
  Record<Language, Readonly<Record<MessageKey, string>>>
> = { en, es };

let current: Language = 'en';

/** Spanish if the first browser language starts with `es`, English otherwise. */
export function pickLanguage(browserLanguages: readonly string[]): Language {
  const first = browserLanguages.at(0)?.trim().toLowerCase() ?? '';
  return /^es(?:[-_]|$)/.test(first) ? 'es' : 'en';
}

export function setLanguage(language: Language): void {
  current = language;
}

export function getLanguage(): Language {
  return current;
}

/** The parameter names written as `{name}` in one text. */
export function paramNames(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

export function t<K extends MessageKey>(
  key: K,
  ...args: [ParamNames<(typeof en)[K]>] extends [never]
    ? []
    : [params: ParamsOf<K>]
): string {
  const params: Readonly<Record<string, string | number>> = args[0] ?? {};
  return catalogs[current][key].replace(/\{(\w+)\}/g, (_, name: string) =>
    String(params[name] ?? ''),
  );
}
