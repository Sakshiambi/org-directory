import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslationParams, TranslationService } from './translation.service';

/** Usage: {{ 'directory.heading' | t }} or {{ 'load.progress' | t: { loaded: 25, total: 137 } }} */
@Pipe({ name: 't' })
export class TranslatePipe implements PipeTransform {
  private readonly translations = inject(TranslationService);

  transform(key: string, params?: TranslationParams): string {
    return this.translations.t(key, params);
  }
}
