import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export type TranslationParams = Readonly<Record<string, string | number>>;

/**
 * Minimal runtime translation: one JSON file per language in public/i18n.
 * Keys are dotted paths ("directory.heading"). Placeholders use {name}.
 * Plurals: if params.count is a number and the key resolves to an object with
 * Intl.PluralRules categories ("one", "other"), the right form is picked.
 *
 * Loaded before bootstrap (provideAppInitializer), so the dictionary is fixed
 * for the lifetime of the app and the `t` pipe can stay pure.
 */
@Injectable({ providedIn: 'root' })
export class TranslationService {
  private readonly http = inject(HttpClient);
  private readonly dictionary = signal<Record<string, unknown>>({});
  private readonly _lang = signal('en');
  private pluralRules = new Intl.PluralRules('en');

  readonly lang = this._lang.asReadonly();

  async load(lang: string): Promise<void> {
    const dictionary = await firstValueFrom(this.http.get<Record<string, unknown>>(`i18n/${lang}.json`));
    this.dictionary.set(dictionary);
    this._lang.set(lang);
    this.pluralRules = new Intl.PluralRules(lang);
    document.documentElement.lang = lang;
  }

  t(key: string, params?: TranslationParams): string {
    let entry = lookup(this.dictionary(), key);
    if (isRecord(entry) && typeof params?.['count'] === 'number') {
      const category = this.pluralRules.select(params['count']);
      entry = entry[category] ?? entry['other'];
    }
    if (typeof entry !== 'string') {
      console.warn(`[i18n] Missing translation for "${key}"`);
      return key;
    }
    return params ? interpolate(entry, params) : entry;
  }
}

function lookup(dictionary: Record<string, unknown>, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (isRecord(node) ? node[part] : undefined), dictionary);
}

function interpolate(template: string, params: TranslationParams): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
