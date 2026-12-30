import { Routes } from '@angular/router'
import { resumePendingOperation } from './core/pending-operation.guard'
import { redirectSignedInUser, requireRole } from './core/role.guard'

export const routes: Routes = [
    {
        path: 'login',
        title: 'Ingreso | Pronto pago',
        canActivate: [redirectSignedInUser],
        loadComponent: () => import('./features/auth/login.page').then(file => file.LoginPage),
    },
    {
        path: 'invoices',
        title: 'Facturas | Pronto pago',
        canActivate: [requireRole('SUPPLIER'), resumePendingOperation],
        loadComponent: () =>
            import('./features/invoices/invoices.page').then(file => file.InvoicesPage),
    },
    {
        path: 'quotes/:id',
        title: 'Cotización | Pronto pago',
        canActivate: [requireRole('SUPPLIER'), resumePendingOperation],
        loadComponent: () =>
            import('./features/negotiations/quote.page').then(file => file.QuotePage),
    },
    {
        path: 'negotiations',
        title: 'Negociaciones | Pronto pago',
        canActivate: [requireRole('SUPPLIER', 'OPERATOR'), resumePendingOperation],
        loadComponent: () =>
            import('./features/negotiations/negotiation-list.page').then(
                file => file.NegotiationListPage,
            ),
    },
    {
        path: 'negotiations/:id',
        title: 'Negociación | Pronto pago',
        canActivate: [requireRole('SUPPLIER', 'OPERATOR'), resumePendingOperation],
        loadComponent: () =>
            import('./features/negotiations/negotiation-detail.page').then(
                file => file.NegotiationDetailPage,
            ),
    },
    { path: '**', redirectTo: 'login' },
]
