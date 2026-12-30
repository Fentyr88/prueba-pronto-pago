import { Routes } from '@angular/router'
import { resumePendingConfirmation } from './core/pending-confirmation.guard'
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
        canActivate: [requireRole('SUPPLIER'), resumePendingConfirmation],
        loadComponent: () =>
            import('./features/invoices/invoices.page').then(file => file.InvoicesPage),
    },
    {
        path: 'quotes/:id',
        title: 'Cotización | Pronto pago',
        canActivate: [requireRole('SUPPLIER')],
        loadComponent: () =>
            import('./features/negotiations/quote.page').then(file => file.QuotePage),
    },
    {
        path: 'operator',
        title: 'Operador | Pronto pago',
        canActivate: [requireRole('OPERATOR')],
        loadComponent: () =>
            import('./features/operator/operator.page').then(file => file.OperatorPage),
    },
    { path: '**', redirectTo: 'login' },
]
