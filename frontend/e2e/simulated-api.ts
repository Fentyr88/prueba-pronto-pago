import { Page, Route } from '@playwright/test'

export type UserName = 'proveedor1' | 'proveedor2' | 'operador'

const API_URL = 'http://localhost:3000/api'
const PAGE_SIZE = 20

export const createInvoice = (id: string, changes: object = {}) => ({
    id,
    payerId: 'P-001',
    amount: '10000.00',
    dueDate: '2026-04-16',
    status: 'AVAILABLE',
    isEligible: true,
    ineligibilityReason: null as string | null,
    ...changes,
})

export type Invoice = ReturnType<typeof createInvoice>

export const createIneligibleInvoice = (id: string, ineligibilityReason: string) =>
    createInvoice(id, { isEligible: false, ineligibilityReason })

export const CREDIT_LINE = {
    payerId: 'P-001',
    limitAmount: '50000.00',
    reservedAmount: '12500.50',
    usedAmount: '1006.00',
    availableAmount: '36493.50',
}

const createLogin = (email: string) => {
    const isOperator = email.startsWith('operador')
    return {
        accessToken: `token-${email}`,
        expiresInSeconds: 1800,
        user: {
            email,
            role: isOperator ? 'OPERATOR' : 'SUPPLIER',
            supplierId: isOperator ? null : 'S-001',
        },
    }
}

export const answerError = (route: Route, status: number, code: string, details: object[] = []) =>
    route.fulfill({
        status,
        json: { code, message: 'Message', details, correlationId: 'correlation-1' },
    })

export const routeApi = (page: Page, path: string, answer: (route: Route) => Promise<void>) =>
    page.route(`${API_URL}${path}`, answer)

export const simulateApi = async (page: Page, invoices: Invoice[] = [createInvoice('INV-001')]) => {
    await routeApi(page, '/auth/login', route => {
        const { email } = route.request().postDataJSON() as { email: string }
        return route.fulfill({ json: createLogin(email) })
    })
    await routeApi(page, '/invoices?*', route => {
        const pageNumber = Number(new URL(route.request().url()).searchParams.get('page'))
        const start = (pageNumber - 1) * PAGE_SIZE
        return route.fulfill({
            json: {
                items: invoices.slice(start, start + PAGE_SIZE),
                page: pageNumber,
                pageSize: PAGE_SIZE,
                total: invoices.length,
            },
        })
    })
    await routeApi(page, '/negotiations?*', route =>
        route.fulfill({ json: { items: [], total: 0 } }),
    )
    await routeApi(page, '/credit-lines/P-001', route => route.fulfill({ json: CREDIT_LINE }))
}

export const signIn = async (page: Page, user: UserName = 'proveedor1') => {
    await page.goto('/')
    await page.getByLabel('Correo').fill(`${user}@demo.test`)
    await page.getByLabel('Contraseña').fill('any-password')
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await page.getByRole('heading', { level: 1, name: /^(Facturas|Negociaciones)$/ }).waitFor()
}
