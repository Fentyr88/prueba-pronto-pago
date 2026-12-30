import { expect, test } from '@playwright/test'

const ROOT_ENVIRONMENT_FILE = '../.env'

const SCREENS = [
    { email: 'proveedor1@demo.test', content: /INV-001/ },
    { email: 'proveedor2@demo.test', content: /INV-010/ },
    { email: 'operador@demo.test', content: /Negociaciones/ },
]

test('the three users sign in against the real API', async ({ page }) => {
    process.loadEnvFile(ROOT_ENVIRONMENT_FILE)
    const password = process.env['SEED_USER_PASSWORD'] ?? ''

    for (const { email, content } of SCREENS) {
        await page.goto('/')
        await page.getByLabel('Correo').fill(email)
        await page.getByLabel('Contraseña').fill(password)
        await page.getByRole('button', { name: 'Ingresar' }).click()
        await expect(page.getByRole('main')).toContainText(content)
        if (!email.startsWith('operador')) {
            await expect(page.getByRole('region', { name: /Cupo/ })).toContainText('Disponible')
        }
        await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    }
})
