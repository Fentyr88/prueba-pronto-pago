import globals from 'globals'
import { createSharedConfig } from '../eslint.shared.mjs'

const EXACT_MONEY_MESSAGE = 'Money is exact decimal: use Prisma.Decimal.'

export default [
    ...createSharedConfig(import.meta.dirname),
    { languageOptions: { globals: globals.node } },
    {
        files: ['src/pricing/**/*.ts'],
        rules: {
            'no-restricted-syntax': [
                'error',
                { selector: "CallExpression[callee.name='Number']", message: EXACT_MONEY_MESSAGE },
                {
                    selector: "CallExpression[callee.name='parseFloat']",
                    message: EXACT_MONEY_MESSAGE,
                },
                {
                    selector:
                        "CallExpression[callee.object.name='Number'][callee.property.name='parseFloat']",
                    message: EXACT_MONEY_MESSAGE,
                },
                {
                    selector:
                        "CallExpression[callee.object.name='Math'][callee.property.name='round']",
                    message: EXACT_MONEY_MESSAGE,
                },
            ],
        },
    },
    {
        files: ['**/*.spec.ts', '**/*.e2e-spec.ts'],
        languageOptions: { globals: globals.jest },
        rules: { 'max-lines-per-function': 'off' },
    },
]
