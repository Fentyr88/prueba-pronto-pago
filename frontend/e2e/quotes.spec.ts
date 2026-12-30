import AxeBuilder from '@axe-core/playwright'
import { expect, Page, Route, test } from '@playwright/test'
import {
    answerError,
    createInvoice,
    CREDIT_LINE,
    routeApi,
    signIn,
    simulateApi,
} from './simulated-api'

const FIFTEEN_MINUTES = 900
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const QUOTE = {
    supplierId: 'S-001',
    payerId: 'P-001',
    valueDate: '2026-03-02',
    quotedAt: '2026-03-02T15:00:00.000Z',
    expiresAt: '2026-03-02T15:15:00.000Z',
    totalAmount: '12500.50',
    totalDiscount: '150.00',
    totalFee: '62.50',
    totalNet: '12288.00',
    treasuryPaymentId: null,
    events: [],
    invoices: [
        {
            invoiceId: 'INV-001',
            amount: '10000.00',
            termDays: 45,
            annualRate: '0.1050',
            discount: '131.25',
            fee: '50.00',
            net: '9818.75',
        },
        {
            invoiceId: 'INV-002',
            amount: '2500.50',
            termDays: 30,
            annualRate: '0.0900',
            discount: '18.75',
            fee: '12.50',
            net: '2469.25',
        },
    ],
}

type Answer = (route: Route) => Promise<void>

const simulateNegotiations = async (page: Page) => {
    const server = {
        status: 'QUOTED',
        remainingSeconds: FIFTEEN_MINUTES,
        quoteKeys: [] as string[],
        confirmKeys: [] as string[],
        reservations: 0,
        answerQuote: null as Answer | null,
        answerConfirm: null as Answer | null,
    }
    const getQuoteId = (route: Route) => new URL(route.request().url()).pathname.split('/')[3]
    const getKey = (route: Route) => route.request().headers()['idempotency-key'] ?? ''

    await simulateApi(page, [createInvoice('INV-001'), createInvoice('INV-002')])
    await routeApi(page, '/credit-lines/P-001', route =>
        route.fulfill({
            json: {
                ...CREDIT_LINE,
                availableAmount: server.reservations ? '23993.00' : CREDIT_LINE.availableAmount,
            },
        }),
    )
    await routeApi(page, '/negotiations', route => {
        server.quoteKeys.push(getKey(route))
        const { status } = server
        return (
            server.answerQuote?.(route) ??
            route.fulfill({
                status: 201,
                json: {
                    ...QUOTE,
                    id: `quote-${new Set(server.quoteKeys).size}`,
                    status,
                    remainingSeconds: FIFTEEN_MINUTES,
                },
            })
        )
    })
    await routeApi(page, '/negotiations/*', route => {
        const { status, remainingSeconds } = server
        return route.fulfill({
            json: { ...QUOTE, id: getQuoteId(route), status, remainingSeconds },
        })
    })
    await routeApi(page, '/negotiations/*/confirm', route => {
        const key = getKey(route)
        const isRepeated = server.confirmKeys.includes(key)
        server.confirmKeys.push(key)
        if (server.answerConfirm) {
            return server.answerConfirm(route)
        }
        if (!isRepeated && server.status === 'QUOTED') {
            server.reservations++
            server.status = 'CONFIRMED'
        }
        return route.fulfill({ status: 202, json: { id: getQuoteId(route), status: 'CONFIRMED' } })
    })
    return server
}

type Server = Awaited<ReturnType<typeof simulateNegotiations>>

const reserveAndLoseAnswer =
    (server: Server): Answer =>
    route => {
        server.reservations++
        server.status = 'CONFIRMED'
        server.answerConfirm = null
        return route.abort()
    }

const selectInvoices = async (page: Page) => {
    await page.getByRole('checkbox', { name: 'INV-001' }).check()
    await page.getByRole('checkbox', { name: 'INV-002' }).check()
}

const openQuote = async (page: Page) => {
    await signIn(page)
    await selectInvoices(page)
    await page.getByRole('button', { name: 'Cotizar' }).click()
    await confirmButton(page).waitFor()
}

const confirmButton = (page: Page) => page.getByRole('button', { name: 'Confirmar' })
const requoteButton = (page: Page) => page.getByRole('button', { name: 'Cotizar otra vez' })
const checkButton = (page: Page) => page.getByRole('button', { name: 'Consultar el estado' })
const retryButton = (page: Page) =>
    page.getByRole('button', { name: 'Reintentar con la misma clave' })
const unknownResult = (page: Page) => page.getByRole('heading', { name: 'Resultado desconocido' })
const confirmedResult = (page: Page) =>
    page.getByRole('heading', { name: 'Negociación confirmada' })

const hasPendingOperation = (page: Page) =>
    page.evaluate(() => sessionStorage.getItem('early-payment.pending-operation') !== null)

const expectAccessibleAndNarrow = async (page: Page) => {
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
    expect(violations).toEqual([])
    const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
}

test('the quote shows the amounts, terms and value date of the backend', async ({ page }) => {
    await simulateNegotiations(page)
    await openQuote(page)

    const totals = page.getByRole('region', { name: 'Totales' })
    await expect(totals.getByRole('definition')).toHaveText([
        'USD 12.288,00',
        'USD 12.500,50',
        'USD 150,00',
        'USD 62,50',
        '02/03/2026',
    ])
    const invoice = page.getByRole('listitem').filter({ hasText: 'INV-001' })
    await expect(invoice.getByRole('definition')).toHaveText([
        'USD 10.000,00',
        '45 días',
        '10,50%',
        'USD 131,25',
        'USD 50,00',
        'USD 9.818,75',
    ])
    await expect(page.getByRole('listitem').filter({ hasText: 'INV-002' })).toContainText('9,00%')
    await expect(page.getByRole('region', { name: /Cupo/ })).toContainText('USD 36.493,50')
})

test('an expired quote can only be quoted again', async ({ page }) => {
    const server = await simulateNegotiations(page)
    await page.clock.install()
    await openQuote(page)
    await expect(page.getByRole('timer')).toHaveText(/1[45]:\d\d/)

    server.answerConfirm = route => route.abort()
    await confirmButton(page).click()
    await expect(unknownResult(page)).toBeVisible()
    server.remainingSeconds = 0
    await page.clock.fastForward(FIFTEEN_MINUTES * 1000)
    await expect(checkButton(page)).toBeVisible()
    await expect(retryButton(page)).toBeVisible()
    await expect(requoteButton(page)).toBeHidden()
    expect(await hasPendingOperation(page)).toBe(true)

    await checkButton(page).click()
    await expect(page.getByRole('heading', { name: 'La cotización venció' })).toBeVisible()
    expect(await hasPendingOperation(page)).toBe(false)

    server.remainingSeconds = 60
    await requoteButton(page).click()
    await expect(confirmButton(page)).toBeVisible()
    expect(new Set(server.quoteKeys).size).toBe(2)

    await page.clock.fastForward(60 * 1000)
    await expect(requoteButton(page)).toBeVisible()
    await expect(confirmButton(page)).toBeHidden()
})

test('from 1 to 50 invoices can be quoted', async ({ page }) => {
    await simulateApi(
        page,
        Array.from({ length: 51 }, (_, index) => createInvoice(`INV-${101 + index}`)),
    )
    await signIn(page)
    const quoteButton = page.getByRole('button', { name: 'Cotizar' })
    await page.getByRole('checkbox', { name: 'INV-101' }).waitFor()
    await expect(quoteButton).toBeDisabled()

    for (let id = 101; id <= 150; id++) {
        if (id === 121 || id === 141) {
            await page.getByRole('button', { name: 'Siguiente' }).click()
        }
        await page.getByRole('checkbox', { name: `INV-${id}` }).check()
    }
    await expect(quoteButton).toBeEnabled()

    await page.getByRole('checkbox', { name: 'INV-151' }).check()
    await expect(quoteButton).toBeDisabled()
    await expect(page.getByText('Puedes cotizar máximo 50 facturas. Quita 1.')).toBeVisible()
})

test('a rejected batch shows the reason of each invoice', async ({ page }) => {
    const server = await simulateNegotiations(page)
    await signIn(page)
    await selectInvoices(page)
    const rejections = [
        { reasons: ['TERM_TOO_SHORT', 'INVOICE_NOT_FOUND'], texts: [/menor a 10/, /No existe/] },
        { reasons: ['MIXED_PAYERS', 'MIXED_PAYERS'], texts: [/mismo pagador/, /mismo pagador/] },
    ]

    for (const { reasons, texts } of rejections) {
        server.answerQuote = route =>
            answerError(route, 422, 'INVOICES_NOT_ELIGIBLE', [
                { invoiceId: 'INV-001', reason: reasons[0], message: 'Message' },
                { invoiceId: 'INV-002', reason: reasons[1], message: 'Message' },
            ])
        await page.getByRole('button', { name: 'Cotizar' }).click()
        await expect(page.getByRole('alert').getByRole('listitem')).toHaveText(texts)
    }
    expect(new Set(server.quoteKeys).size).toBe(2)
})

test('a double click confirms once and updates the credit', async ({ page }) => {
    const server = await simulateNegotiations(page)
    await openQuote(page)

    await confirmButton(page).evaluate((button: HTMLButtonElement) => {
        button.click()
        button.click()
    })

    await expect(confirmedResult(page)).toBeVisible()
    await expect(page.getByRole('region', { name: /Cupo/ })).toContainText('USD 23.993,00')
    expect(server.confirmKeys).toHaveLength(1)
    expect(await hasPendingOperation(page)).toBe(false)
})

test('a reload while confirming shows the unknown result and its status', async ({ page }) => {
    const server = await simulateNegotiations(page)
    await openQuote(page)
    server.answerConfirm = () => new Promise(() => {})
    await confirmButton(page).click()
    await expect.poll(() => server.confirmKeys.length).toBe(1)

    await page.reload()
    await expect(unknownResult(page)).toBeVisible()
    await page.goto('/invoices')
    await expect(unknownResult(page)).toBeVisible()

    server.status = 'CONFIRMED'
    await checkButton(page).click()
    await expect(confirmedResult(page)).toBeVisible()
    expect(await hasPendingOperation(page)).toBe(false)
})

test('a retry after a lost answer shows the result without another reservation', async ({
    page,
}) => {
    const server = await simulateNegotiations(page)
    await openQuote(page)
    server.answerConfirm = reserveAndLoseAnswer(server)
    await confirmButton(page).click()
    await expect(unknownResult(page)).toBeVisible()

    await retryButton(page).click()

    await expect(confirmedResult(page)).toBeVisible()
    expect(server.confirmKeys).toHaveLength(2)
    expect(new Set(server.confirmKeys).size).toBe(1)
    expect(server.reservations).toBe(1)
})

test('a repeated quote shows the current remaining time', async ({ page }) => {
    const server = await simulateNegotiations(page)
    await signIn(page)
    await selectInvoices(page)
    server.answerQuote = route => route.abort()
    await page.getByRole('button', { name: 'Cotizar' }).click()
    await expect(page.getByRole('alert')).toContainText('No sabemos si se creó la cotización')

    await page.reload()
    server.answerQuote = null
    server.remainingSeconds = 300
    await page.getByRole('button', { name: 'Reintentar' }).click()

    await expect(page.getByRole('timer')).toHaveText(/(5:00|4:5\d)/)
    expect(server.quoteKeys).toHaveLength(2)
    expect(new Set(server.quoteKeys).size).toBe(1)
})

test('insufficient credit and an expired quote have different messages', async ({ page }) => {
    const server = await simulateNegotiations(page)
    await openQuote(page)

    server.answerConfirm = route => answerError(route, 409, 'INSUFFICIENT_CREDIT')
    await confirmButton(page).click()
    await expect(page.getByRole('alert')).toContainText('El cupo disponible no alcanza')

    server.answerConfirm = route => {
        server.remainingSeconds = 0
        return answerError(route, 409, 'QUOTE_EXPIRED')
    }
    await confirmButton(page).click()
    await expect(page.getByRole('heading', { name: 'La cotización venció' })).toBeVisible()
    await expect(page.getByText('El cupo disponible no alcanza')).toBeHidden()
    expect(new Set(server.confirmKeys).size).toBe(2)
})

test('signing out leaves nothing pending for the next user', async ({ page }) => {
    const server = await simulateNegotiations(page)
    await openQuote(page)
    server.answerConfirm = route => route.abort()
    await confirmButton(page).click()
    await expect(unknownResult(page)).toBeVisible()

    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await expect(page).toHaveURL('/login')
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0)

    await signIn(page, 'proveedor2')
    await expect(page.getByRole('checkbox', { name: 'INV-001' })).toBeVisible()
    await expect(page).toHaveURL('/invoices')
})

test('quoting and confirming work with the keyboard and are announced', async ({ page }) => {
    await simulateNegotiations(page)
    await signIn(page)
    await page.getByRole('checkbox', { name: 'INV-001' }).focus()
    await page.keyboard.press('Space')
    await expect(page.getByRole('button', { name: 'Cotizar' })).toBeEnabled()
    await page.getByRole('button', { name: 'Cotizar' }).focus()
    await page.keyboard.press('Enter')

    await confirmButton(page).waitFor()
    for (let presses = 0; presses < 5; presses++) {
        await page.keyboard.press('Tab')
        if (await confirmButton(page).evaluate(button => button === document.activeElement)) {
            break
        }
    }
    await expect(confirmButton(page)).toBeFocused()
    await expect(confirmButton(page)).toHaveCSS('outline-style', 'solid')
    await page.keyboard.press('Enter')

    await expect(page.locator('[aria-live="polite"]')).toHaveText('Negociación confirmada.')
})

test('every step meets WCAG 2.2 AA and does not scroll sideways at 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    const server = await simulateNegotiations(page)
    await openQuote(page)
    await expect(page.getByRole('region', { name: /Cupo/ })).toBeVisible()
    await expectAccessibleAndNarrow(page)

    server.answerConfirm = route => route.abort()
    await confirmButton(page).click()
    await expect(unknownResult(page)).toBeVisible()
    await expectAccessibleAndNarrow(page)

    server.answerConfirm = null
    await retryButton(page).click()
    await expect(confirmedResult(page)).toBeVisible()
    await expectAccessibleAndNarrow(page)
})
