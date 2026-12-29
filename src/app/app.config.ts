import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';
import { routes } from './app.routes';
import { TranslationService } from './i18n/translation.service';
import { mockApiInterceptor } from './mock-api/mock-organisations-backend';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Hash routing: works on any static host (GitHub Pages, StackBlitz) without
    // rewrite rules, and the filtered view is still a shareable URL.
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
    provideHttpClient(withInterceptors([mockApiInterceptor])),
    provideAppInitializer(async () => {
      // inject() must run before the first await: the injection context ends there.
      const translations = inject(TranslationService);
      const title = inject(Title);
      await translations.load('en');
      title.setTitle(translations.t('app.title'));
    }),
  ],
};
