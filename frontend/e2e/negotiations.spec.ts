import { expect, Page, Route, test } from '@playwright/test'
import { expectAccessibleAndNarrow } from './accessibility'
import { answerError, routeApi, signIn, simulateApi, UserName } from './simulated-api'

const ID = 'negotiation-1'
const DETAIL_PATH = `/negotiations/${ID}`
const PAGE_SIZE = 20

const createEvent = (type: string, changes: object = {}) => ({
    type,
    fromStatus: null as string | null,
    toStatus: type,
    actor: 'SYSTEM',
    correlationId: 'correlation-1',
    occurredAt: '2026-03-02T15:00:00.000Z',
    ...changes,
})

const QUOTED = createEvent('QUOTED', { actor: 'user-1' })
const CONFIRMED = createEvent('CONFIRMED', { actor: 'user-1', fromStatus: 'QUOTED' })
const DISBURSING = createEvent('DISBURSING', { fromStatus: 'CONFIRMED' })
const FAILED = createEvent('DISBURSEMENT_FAILED', { fromStatus: 'DISBURSING' })
const FAILED_EVENTS = [QUOTED, CONFIRMED, DISBURSING, createEvent('PAYMENT_REJECTED'), FAILED]

const createNegotiation = (id: string, status: string, supplierId = 'S-001') => ({
    id,
    status,
    supplierId,
    payerId: 'P-001',
    valueDate: '2026-03-02',
    quotedAt: '2026-03-03T03:30:00.000Z',
    expiresAt: '2026-03-03T03:45:00.000Z',
    totalAmount: '10000.00',
    totalDiscount: '131.25',
    totalFee: '50.00',
    totalNet: '9818.75',
})

const INVOICE = {
    invoiceId: 'INV-001',
    amount: '10000.00',
    termDays: 45,
    annualRate: '0.1050',
    discount: '131.25',
    fee: '50.00',
    net: '9818.75',
}

type Answer = (route: Route) => Promise<void>

const simulateDetail = async (page: Page, status: string, events = [QUOTED, CONFIRMED]) => {
    const server = {
        status,
        events,
        isReadFailing: false,
        reads: 0,
        keys: [] as string[],
        answerAction: null as Answer | null,
        change: (nextStatus: string, ...nextEvents: typeof events) => {
            server.status = nextStatus
            server.events = [...server.events, ...nextEvents]
        },
    }
    await simulateApi(page)
    await routeApi(page, '/negotiations/*', route => {
        server.reads++
        return server.isReadFailing
            ? route.abort()
            : route.fulfill({
                  json: {
                      ...createNegotiation(ID, server.status),
                      treasuryPaymentId: server.status === 'DISBURSED' ? 'payment-1' : null,
                      remainingSeconds: server.status === 'QUOTED' ? 600 : 0,
                      invoices: [INVOICE],
                      events: server.events,
                  },
              })
    })
    await routeApi(page, '/negotiations/*/*', route => {
        server.keys.push(route.request().headers()['idempotency-key'] ?? '')
        return server.answerAction?.(route) ?? route.abort()
    })
    return server
}

const openDetail = async (page: Page, user: UserName = 'proveedor1') => {
    await signIn(page, user)
    await page.goto(DETAIL_PATH)
    await page.getByRole('heading', { name: 'Línea de tiempo' }).waitFor()
}

const clickButton = (page: Page, name: string) =>
    page.getByRole('button', { name, exact: true }).click()

const confirmInDialog = (page: Page, name: string) =>
    page.getByRole('dialog').getByRole('button', { name }).click()

const announcement = (page: Page) => page.locator('p[aria-live="polite"].sr-only')
const statusSection = (page: Page) => page.getByRole('region', { name: 'Estado' })
const panelTitle = (page: Page, name: string) => page.getByRole('heading', { name })

const simulateList = async (page: Page, negotiations: ReturnType<typeof createNegotiation>[]) => {
    await simulateApi(page)
    await routeApi(page, '/negotiations?*', route => {
        const query = new URL(route.request().url()).searchParams
        const status = query.get('status')
        const start = (Number(query.get('page')) - 1) * PAGE_SIZE
        const items = negotiations.filter(item => !status || item.status === status)
        return route.fulfill({
            json: { items: items.slice(start, start + PAGE_SIZE), total: items.length },
        })
    })
}

test('a supplier pages through the list and opens a negotiation', async ({ page }) => {
    await simulateDetail(page, 'DISBURSED')
    await simulateList(
        page,
        Array.from({ length: 21 }, (_, index) =>
            createNegotiation(`negotiation-${index + 1}`, 'DISBURSED'),
        ),
    )
    await signIn(page)
    await page.getByRole('link', { name: 'Negociaciones' }).click()

    const first = page.getByRole('listitem').filter({ hasText: 'Negociación del' }).first()
    await expect(first).toContainText('02/03/2026, 22:30')
    await expect(first).toContainText('Pagada')
    await expect(first.getByRole('definition')).toHaveText(['USD 10.000,00', 'USD 9.818,75'])
    await expect(page.getByLabel('Estado')).toBeHidden()

    await clickButton(page, 'Siguiente')
    await expect(page.getByText('Página 2 de 2')).toBeVisible()
    await expect(page.getByRole('link', { name: /Negociación del/ })).toHaveCount(1)
    await expect(page.getByRole('main')).not.toBeFocused()
    await page.goBack()
    await page
        .getByRole('link', { name: /Negociación del/ })
        .first()
        .click()
    await expect(page).toHaveURL(DETAIL_PATH)
    await expect(statusSection(page)).toContainText('Pagada')
    await page.getByRole('link', { name: 'Facturas' }).click()
    await expect(page).toHaveURL('/invoices')
})

test('an operator filters every supplier by status and keeps the filter', async ({ page }) => {
    await simulateDetail(page, 'DISBURSEMENT_FAILED', FAILED_EVENTS)
    await simulateList(page, [
        createNegotiation('negotiation-2', 'DISBURSED', 'S-001'),
        createNegotiation(ID, 'DISBURSEMENT_FAILED', 'S-002'),
    ])
    await signIn(page, 'operador')
    await expect(page.getByRole('link', { name: /Negociación del/ })).toHaveCount(2)

    await page.getByLabel('Estado').selectOption('Pago fallido')
    const negotiation = page.getByRole('listitem').filter({ hasText: 'Negociación del' })
    await expect(negotiation).toHaveCount(1)
    await expect(negotiation).toContainText('S-002')

    await negotiation.getByRole('link').click()
    await expect(page).toHaveURL(DETAIL_PATH)
    await page.goBack()
    await expect(page.getByLabel('Estado')).toHaveValue('DISBURSEMENT_FAILED')
    await expect(negotiation).toHaveCount(1)

    await page.getByLabel('Estado').selectOption('Cancelada')
    await expect(page.getByText('No hay negociaciones.')).toBeVisible()
})

test('the timeline explains an unknown payment and how it was resolved', async ({ page }) => {
    await simulateDetail(page, 'DISBURSED', [
        ...FAILED_EVENTS,
        createEvent('DISBURSING', { actor: 'user-3', fromStatus: 'DISBURSEMENT_FAILED' }),
        createEvent('PAYMENT_RESULT_UNKNOWN'),
        createEvent('LOOKUP_PAID', { occurredAt: '2026-03-02T15:00:05.000Z' }),
        createEvent('DISBURSED', { fromStatus: 'DISBURSING' }),
    ])
    await openDetail(page)

    await expect(
        page.getByRole('list', { name: 'Línea de tiempo' }).getByRole('listitem'),
    ).toHaveText([
        /Se creó la cotización\..*Proveedor ·.*02\/03\/2026, 10:00:00/,
        /Se confirmó la negociación.*Proveedor/,
        /Empezó el pago\..*Sistema/,
        /rechazó el pago de forma definitiva.*Sistema/,
        /No se pudo completar el pago.*Sistema/,
        /Se pidió reintentar el pago\..*Operador del banco/,
        /Tesorería no respondió: no se sabe si el pago se hizo\..*Sistema/,
        /el pago sí se había hecho\. No se pagó otra vez\..*Sistema.*10:00:05/,
        /El pago quedó registrado\..*Sistema/,
    ])
    await expect(page.getByRole('region', { name: 'Totales' })).toContainText('USD 9.818,75')
    await expect(page.getByText('INV-001')).toBeVisible()
    await expect(page.getByText('Pago en tesorería: payment-1')).toBeVisible()
})

test('the status changes without a reload, also after a failed update', async ({ page }) => {
    const server = await simulateDetail(page, 'CONFIRMED')
    await openDetail(page)
    await expect(announcement(page)).toHaveText('Estado: Confirmada.')

    server.isReadFailing = true
    const notice = page.getByText('No pudimos actualizar.')
    await expect(notice).toBeVisible({ timeout: 10_000 })
    await expect(notice).toContainText('Seguimos intentando.')
    await expect(statusSection(page)).toContainText('Confirmada')

    server.isReadFailing = false
    server.change('DISBURSED', DISBURSING, createEvent('DISBURSED', { fromStatus: 'DISBURSING' }))
    await expect(announcement(page)).toHaveText('Estado: Pagada.', { timeout: 10_000 })
    await expect(notice).toBeHidden()
    await expect(page.getByText('El pago quedó registrado.')).toBeVisible()
})

test('cancelling asks first and explains when the payment already started', async ({ page }) => {
    const server = await simulateDetail(page, 'CONFIRMED')
    await openDetail(page)

    await clickButton(page, 'Cancelar negociación')
    await expect(page.getByRole('dialog')).toContainText('No se puede deshacer')
    await confirmInDialog(page, 'Volver')
    await expect(page.getByRole('dialog')).toBeHidden()
    expect(server.keys).toHaveLength(0)

    server.answerAction = route => {
        server.change('DISBURSING', DISBURSING)
        return answerError(route, 409, 'NEGOTIATION_NOT_CANCELLABLE')
    }
    await clickButton(page, 'Cancelar negociación')
    await confirmInDialog(page, 'Cancelar negociación')
    await expect(page.getByRole('alert')).toContainText(
        'Ya no se puede cancelar. Revisa su estado actual.',
    )
    await expect(statusSection(page)).toContainText('Pago en proceso')
    await expect(page.getByRole('button', { name: 'Cancelar negociación' })).toBeHidden()
})

test('closing explains why it is not possible and retrying pays', async ({ page }) => {
    const server = await simulateDetail(page, 'DISBURSEMENT_FAILED', FAILED_EVENTS)
    await openDetail(page, 'operador')
    const rejections = [
        {
            status: 503,
            code: 'TREASURY_STATUS_UNKNOWN',
            message: /no respondió.*Intenta más tarde/,
        },
        { status: 409, code: 'PAYMENT_ALREADY_EXECUTED', message: /sí se hizo.*Reintenta/ },
    ]
    for (const { status, code, message } of rejections) {
        server.answerAction = route => answerError(route, status, code)
        await clickButton(page, 'Cerrar negociación')
        await confirmInDialog(page, 'Cerrar negociación')
        await expect(page.getByRole('alert')).toHaveText(message)
    }

    server.answerAction = route => {
        server.change(
            'DISBURSING',
            createEvent('DISBURSING', { actor: 'user-3', fromStatus: 'DISBURSEMENT_FAILED' }),
        )
        return route.fulfill({ status: 202, json: { id: ID, status: 'DISBURSING' } })
    }
    await clickButton(page, 'Reintentar pago')
    await expect(statusSection(page)).toContainText('Pago en proceso')
    await expect(page.getByRole('alert')).toBeHidden()
    server.change('DISBURSED', createEvent('LOOKUP_PAID'))
    await expect(statusSection(page)).toContainText('Pagada')
    expect(server.keys).toHaveLength(3)
})

test('an unresolved operation cannot be left or replaced', async ({ page }) => {
    const server = await simulateDetail(page, 'QUOTED', [QUOTED])
    await signIn(page)
    await page.goto('/quotes/negotiation-2')
    await page.getByRole('button', { name: 'Confirmar' }).waitFor()
    await page.goto(`/quotes/${ID}`)
    await clickButton(page, 'Confirmar')
    await expect(panelTitle(page, 'Resultado desconocido')).toBeVisible()

    await page.goBack()
    await expect(page).toHaveURL(`/quotes/${ID}`)
    await expect(panelTitle(page, 'Resultado desconocido')).toBeVisible()
    await page.getByRole('link', { name: 'Negociaciones' }).click()
    await expect(page).toHaveURL(`/quotes/${ID}`)

    await clickButton(page, 'Consultar el estado')
    await expect(panelTitle(page, 'Todavía no hay cambios')).toBeVisible()
    await clickButton(page, 'Reintentar con la misma clave')
    await expect(panelTitle(page, 'Resultado desconocido')).toBeVisible()
    await clickButton(page, 'Consultar el estado')
    await clickButton(page, 'Consultar otra vez')
    await clickButton(page, 'Seguir')
    await clickButton(page, 'Confirmar')
    await expect(panelTitle(page, 'Resultado desconocido')).toBeVisible()
    expect(server.keys).toHaveLength(3)
    expect(new Set(server.keys).size).toBe(1)

    server.change('CONFIRMED', CONFIRMED)
    await clickButton(page, 'Consultar el estado')
    await page.getByRole('link', { name: 'Ver la negociación' }).click()
    await expect(page).toHaveURL(DETAIL_PATH)

    await clickButton(page, 'Cancelar negociación')
    await confirmInDialog(page, 'Cancelar negociación')
    await expect(panelTitle(page, 'Resultado desconocido')).toBeVisible()
    await page.reload()
    await expect(panelTitle(page, 'Resultado desconocido')).toBeVisible()
    await page.goto('/invoices')
    await expect(page).toHaveURL(DETAIL_PATH)
    server.change('CANCELLED', createEvent('CANCELLED', { actor: 'user-1' }))
    await expect(panelTitle(page, 'Resultado desconocido')).toBeHidden()
    await expect(statusSection(page)).toContainText('Cancelada')
    await page.getByRole('link', { name: 'Facturas' }).click()
    await expect(page).toHaveURL('/invoices')
})

test('a foreign negotiation is not found, like a missing one', async ({ page }) => {
    await simulateApi(page)
    await routeApi(page, '/negotiations/*', route =>
        answerError(route, 404, 'NEGOTIATION_NOT_FOUND'),
    )
    await signIn(page)

    await page.goto(DETAIL_PATH)

    await expect(page.getByRole('alert')).toContainText('No encontramos esta negociación.')
    await expect(page.getByRole('heading', { name: 'Línea de tiempo' })).toBeHidden()
})

test('every step works with the keyboard and meets WCAG 2.2 AA at 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    const server = await simulateDetail(page, 'DISBURSEMENT_FAILED', FAILED_EVENTS)
    await simulateList(page, [createNegotiation(ID, 'DISBURSEMENT_FAILED')])
    await signIn(page, 'operador')
    await page.getByRole('link', { name: /Negociación del/ }).waitFor()
    await expectAccessibleAndNarrow(page)

    const filter = page.getByLabel('Estado')
    await filter.focus()
    await filter.selectOption('Pago fallido')
    await expect(page).toHaveURL('/negotiations?status=DISBURSEMENT_FAILED')
    await page.getByRole('link', { name: /Negociación del/ }).waitFor()
    await expect(filter).toBeFocused()

    await page.getByRole('link', { name: /Negociación del/ }).focus()
    await page.keyboard.press('Enter')
    const closeButton = page.getByRole('button', { name: 'Cerrar negociación' })
    await closeButton.waitFor()
    await expect(page.getByRole('main')).toBeFocused()
    await expectAccessibleAndNarrow(page)

    await closeButton.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Volver' })).toBeFocused()
    await expect(page.locator(':focus')).toHaveCSS('outline-style', 'solid')
    await expectAccessibleAndNarrow(page)
    await page.keyboard.press('Escape')
    await expect(closeButton).toBeFocused()
    expect(server.keys).toHaveLength(0)

    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('button', { name: 'Volver' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('button', { name: 'Cerrar negociación' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(announcement(page)).toHaveText('Resultado desconocido.')
    await expect(page.getByRole('heading', { name: 'Negociación', exact: true })).toBeFocused()
    await clickButton(page, 'Consultar el estado')
    await expect(announcement(page)).toHaveText('Todavía no hay cambios.')
    await expectAccessibleAndNarrow(page)
    expect(server.keys).toHaveLength(1)
})
