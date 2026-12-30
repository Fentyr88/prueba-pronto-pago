import { Routes } from '@angular/router'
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
        canActivate: [requireRole('SUPPLIER')],
        loadComponent: () =>
            import('./features/invoices/invoices.page').then(file => file.InvoicesPage),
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
