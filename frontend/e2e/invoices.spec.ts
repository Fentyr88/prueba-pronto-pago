import { expect, test } from '@playwright/test'
import { expectAccessibleAndNarrow } from './accessibility'
import {
    answerError,
    createIneligibleInvoice,
    createInvoice,
    routeApi,
    signIn,
    simulateApi,
} from './simulated-api'

const INELIGIBLE_INVOICES = [
    { id: 'INV-101', reason: 'INVOICE_BLOCKED', text: 'Bloqueada' },
    { id: 'INV-102', reason: 'INVOICE_ALREADY_NEGOTIATED', text: 'Ya fue negociada' },
    { id: 'INV-103', reason: 'INVOICE_IN_ACTIVE_NEGOTIATION', text: 'En una negociación activa' },
    { id: 'INV-104', reason: 'AMOUNT_BELOW_MINIMUM', text: 'Vale menos de USD 100,00' },
    { id: 'INV-105', reason: 'TERM_TOO_SHORT', text: 'Plazo menor a 10 días' },
    { id: 'INV-106', reason: 'TERM_TOO_LONG', text: 'Plazo mayor a 120 días' },
    { id: 'INV-107', reason: 'NET_NOT_POSITIVE', text: 'El neto no es mayor que 0' },
]

test('only eligible invoices can be selected and the others show their reason', async ({
    page,
}) => {
    const ineligible = INELIGIBLE_INVOICES.map(({ id, reason }) =>
        createIneligibleInvoice(id, reason),
    )
    await simulateApi(page, [createInvoice('INV-001'), createInvoice('INV-002'), ...ineligible])
    await signIn(page)

    const firstRow = page.getByRole('row', { name: /INV-001/ })
    await expect(firstRow).toContainText('USD 10.000,00')
    await expect(firstRow).toContainText('16/04/2026')

    for (const { id, text } of INELIGIBLE_INVOICES) {
        await expect(page.getByRole('checkbox', { name: id })).toBeDisabled()
        await expect(page.getByRole('row', { name: new RegExp(id) })).toContainText(text)
    }

    await expect(page.getByText('0 facturas seleccionadas')).toBeVisible()
    await page.getByRole('checkbox', { name: 'INV-001' }).check()
    await expect(page.getByText('1 factura seleccionada')).toBeVisible()
    await page.getByRole('checkbox', { name: 'INV-002' }).check()
    await expect(page.getByText('2 facturas seleccionadas')).toBeVisible()
    await page.getByRole('checkbox', { name: 'INV-001' }).uncheck()
    await expect(page.getByText('1 factura seleccionada')).toBeVisible()

    const credit = page.getByRole('region', { name: /Cupo/ })
    await expect(credit.getByRole('term')).toHaveText([
        'Límite',
        'Reservado',
        'Utilizado',
        'Disponible',
    ])
    await expect(credit.getByRole('definition')).toHaveText([
        'USD 50.000,00',
        'USD 12.500,50',
        'USD 1.006,00',
        'USD 36.493,50',
    ])
})

test('the selection is kept between pages', async ({ page }) => {
    const invoices = Array.from({ length: 21 }, (_, index) => createInvoice(`INV-${201 + index}`))
    await simulateApi(page, invoices)
    await signIn(page)
    await page.getByRole('checkbox', { name: 'INV-201' }).check()

    await page.getByRole('button', { name: 'Siguiente' }).click()
    await page.getByRole('checkbox', { name: 'INV-221' }).check()
    await expect(page.getByText('2 facturas seleccionadas')).toBeVisible()

    await page.getByRole('button', { name: 'Anterior' }).click()
    await expect(page.getByRole('checkbox', { name: 'INV-201' })).toBeChecked()
})

test('loading, error with retry, and empty states are shown', async ({ page }) => {
    await simulateApi(page, [])
    let answerRequest = () => {}
    const isReleased = new Promise<void>(resolve => (answerRequest = resolve))
    await routeApi(page, '/invoices?*', async route => {
        await isReleased
        await answerError(route, 500, 'INTERNAL_ERROR')
    })
    await signIn(page)
    await expect(page.getByText('Cargando facturas')).toBeVisible()

    answerRequest()
    await expect(page.getByRole('alert')).toContainText('Ocurrió un error inesperado')

    await simulateApi(page, [])
    await page.getByRole('button', { name: 'Reintentar' }).click()
    await expect(page.getByText('No tienes facturas')).toBeVisible()
})

test('a failed credit line can be retried without losing the invoices', async ({ page }) => {
    await simulateApi(page)
    await routeApi(page, '/credit-lines/P-001', route => answerError(route, 500, 'INTERNAL_ERROR'))
    await signIn(page)
    await expect(page.getByRole('alert')).toBeVisible()
    await page.getByRole('checkbox', { name: 'INV-001' }).check()

    await simulateApi(page)
    await page.getByRole('button', { name: 'Reintentar' }).click()

    await expect(page.getByRole('region', { name: /Cupo/ })).toContainText('Disponible')
    await expect(page.getByRole('checkbox', { name: 'INV-001' })).toBeChecked()
})

test('the whole journey works with the keyboard and the focus is visible', async ({ page }) => {
    await simulateApi(page)
    await page.goto('/login')
    await page.getByLabel('Correo').waitFor()
    await expect(page.getByRole('main')).not.toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.type('proveedor1@demo.test')
    await page.keyboard.press('Tab')
    await page.keyboard.type('any-password')
    await page.keyboard.press('Enter')

    const invoice = page.getByRole('checkbox', { name: 'INV-001' })
    await invoice.waitFor()
    await expect(page.getByRole('main')).toBeFocused()
    for (const name of [/Lista de facturas/, /INV-001/]) {
        await page.keyboard.press('Tab')
        const focused = page.locator(':focus')
        await expect(focused).toHaveAccessibleName(name)
        await expect(focused).toHaveCSS('outline-style', 'solid')
    }
    await page.keyboard.press('Space')
    await expect(invoice).toBeChecked()

    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(page.locator(':focus')).toHaveAccessibleName('Cotizar')
    await page.keyboard.press('Shift+Tab')
    await expect(page.locator(':focus')).toHaveAccessibleName('Cerrar sesión')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/login')
})

const LONG_LIST_SIZE = 20

test('the menu stays visible and never covers the focused control', async ({ page }) => {
    const invoices = Array.from({ length: LONG_LIST_SIZE }, (_, index) =>
        createInvoice(`INV-${index}`),
    )
    await simulateApi(page, invoices)
    await signIn(page)
    const lastInvoice = page.getByRole('checkbox').last()
    await lastInvoice.focus()
    await expect(page.getByRole('link', { name: 'Facturas' })).toBeInViewport({ ratio: 1 })

    for (let step = 1; step < LONG_LIST_SIZE; step++) {
        await page.keyboard.press('Shift+Tab')
        const isCovered = await page.evaluate(() => {
            const headerBottom =
                document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
            const focusedTop = document.activeElement?.getBoundingClientRect().top ?? 0
            return focusedTop < headerBottom
        })
        expect(isCovered).toBe(false)
    }
})

test('every screen meets WCAG 2.2 AA and does not scroll sideways at 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await simulateApi(page, [
        createInvoice('INV-001'),
        createIneligibleInvoice('INV-103', 'INVOICE_IN_ACTIVE_NEGOTIATION'),
    ])
    await page.goto('/login')
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expectAccessibleAndNarrow(page)

    await signIn(page)
    await page.getByRole('checkbox', { name: 'INV-001' }).check()
    await expect(page.getByRole('region', { name: /Cupo/ })).toBeVisible()
    await expectAccessibleAndNarrow(page)

    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await signIn(page, 'operador')
    await expectAccessibleAndNarrow(page)
})
