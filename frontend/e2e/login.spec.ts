import { expect, test } from '@playwright/test'
import { answerError, routeApi, signIn, simulateApi, UserName } from './simulated-api'

const HALF_HOUR_MILLISECONDS = 30 * 60 * 1000

const SCREENS: { user: UserName; heading: string; ownPath: string; otherPath: string }[] = [
    { user: 'proveedor1', heading: 'Facturas', ownPath: '/invoices', otherPath: '/login' },
    { user: 'proveedor2', heading: 'Facturas', ownPath: '/invoices', otherPath: '/login' },
    {
        user: 'operador',
        heading: 'Negociaciones',
        ownPath: '/negotiations',
        otherPath: '/invoices',
    },
]

for (const { user, heading, ownPath, otherPath } of SCREENS) {
    test(`${user} sees only the screen of the role and signs out`, async ({ page }) => {
        await simulateApi(page)
        await signIn(page, user)
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
        await expect(page.getByText(`${user}@demo.test`)).toBeVisible()

        await page.goto(otherPath)
        await expect(page).toHaveURL(ownPath)

        await page.getByRole('button', { name: 'Cerrar sesión' }).click()
        await expect(page).toHaveURL('/login')
        await expect(page.getByText('Tu sesión venció')).toBeHidden()
        expect(await page.evaluate(() => sessionStorage.length)).toBe(0)

        await page.goto(ownPath)
        await expect(page).toHaveURL('/login')
    })
}

test('invalid fields show their message and are not sent', async ({ page }) => {
    let sentRequests = 0
    await routeApi(page, '/auth/login', route => {
        sentRequests++
        return route.abort()
    })
    await page.goto('/login')

    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page.getByLabel('Correo')).toHaveAccessibleDescription('Escribe tu correo.')
    await expect(page.getByLabel('Contraseña')).toHaveAccessibleDescription(
        'Escribe tu contraseña.',
    )
    await expect(page.getByLabel('Correo')).toBeFocused()

    await page.getByLabel('Correo').fill('proveedor1@demo.test')
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page.getByLabel('Contraseña')).toBeFocused()

    await page.getByLabel('Correo').fill('proveedor1@demo')
    await page.getByLabel('Contraseña').fill('a'.repeat(129))
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page.getByLabel('Correo')).toHaveAccessibleDescription(/correo válido/)
    await expect(page.getByLabel('Contraseña')).toHaveAccessibleDescription(/máximo 128/)
    expect(sentRequests).toBe(0)
})

test('each login failure has its own message', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Correo').fill('proveedor1@demo.test')
    await page.getByLabel('Contraseña').fill('any-password')

    const failures = [
        { status: 401, code: 'INVALID_CREDENTIALS', message: /no son correctos/ },
        { status: 429, code: 'TOO_MANY_REQUESTS', message: /Demasiados intentos/ },
        { status: 503, code: 'SERVICE_UNAVAILABLE', message: /no está disponible/ },
    ]
    for (const { status, code, message } of failures) {
        await routeApi(page, '/auth/login', route => answerError(route, status, code))
        await page.getByRole('button', { name: 'Ingresar' }).click()
        await expect(page.getByRole('alert')).toHaveText(message)
    }

    await routeApi(page, '/auth/login', route => route.abort())
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page.getByRole('alert')).toHaveText(/No hay conexión/)
})

test('a reload keeps the session', async ({ page }) => {
    await simulateApi(page)
    await signIn(page)

    await page.reload()

    await expect(page.getByRole('checkbox', { name: 'INV-001' })).toBeVisible()
})

test('an expired token returns to the login with a notice', async ({ page }) => {
    await simulateApi(page)
    await signIn(page)
    await expect(page.getByRole('checkbox', { name: 'INV-001' })).toBeVisible()
    await routeApi(page, '/invoices?*', route => answerError(route, 401, 'UNAUTHENTICATED'))
    await page.reload()
    await expect(page).toHaveURL('/login')
    await expect(page.getByText('Tu sesión venció')).toBeVisible()

    await page.clock.install()
    await signIn(page, 'operador')
    await expect(page.getByText('Tu sesión venció')).toBeHidden()
    await page.clock.setSystemTime(Date.now() + HALF_HOUR_MILLISECONDS + 1000)
    await page.reload()
    await expect(page).toHaveURL('/login')
    await expect(page.getByText('Tu sesión venció')).toBeVisible()
})
