import angular from 'angular-eslint'
import { createSharedConfig } from '../eslint.shared.mjs'

export default [
    { ignores: ['.angular/**', 'playwright-report/**', 'test-results/**'] },
    ...createSharedConfig(import.meta.dirname),
    ...angular.configs.tsRecommended.map(config => ({ ...config, files: ['src/**/*.ts'] })),
    {
        files: ['src/**/*.ts'],
        processor: angular.processInlineTemplates,
        rules: {
            '@angular-eslint/component-selector': [
                'error',
                { type: 'element', prefix: 'app', style: 'kebab-case' },
            ],
            '@angular-eslint/component-class-suffix': [
                'error',
                { suffixes: ['Component', 'Page'] },
            ],
            '@angular-eslint/prefer-on-push-component-change-detection': 'error',
        },
    },
    ...[...angular.configs.templateRecommended, ...angular.configs.templateAccessibility].map(
        config => ({ ...config, files: ['src/**/*.html'] }),
    ),
    {
        files: ['**/*.spec.ts', 'e2e/**/*.ts'],
        rules: { 'max-lines-per-function': 'off' },
    },
]
