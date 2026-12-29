import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { TranslatePipe } from './i18n/translate.pipe';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="skip-link button" (click)="focusMain()">
      {{ 'app.skipToContent' | t }}
    </button>
    <header class="header">
      <a routerLink="/" class="header__title">{{ 'app.title' | t }}</a>
    </header>
    <main id="main" class="main" tabindex="-1">
      <router-outlet />
    </main>
  `,
  styleUrl: './app.css',
})
export class App {
  /** A button, not an #anchor: with hash routing, href="#main" would be read as a route. */
  protected focusMain(): void {
    document.getElementById('main')?.focus();
  }
}
