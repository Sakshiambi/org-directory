import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./organisations/directory/directory-page').then((m) => m.DirectoryPage),
  },
  {
    path: 'new',
    loadComponent: () => import('./organisations/create/create-page').then((m) => m.CreatePage),
  },
  {
    path: '**',
    loadComponent: () => import('./not-found/not-found-page').then((m) => m.NotFoundPage),
  },
];
