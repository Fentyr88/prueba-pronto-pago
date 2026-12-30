import eslint from '@eslint/js'
import prettier from 'eslint-config-prettier'
import sonarjs from 'eslint-plugin-sonarjs'
import tseslint from 'typescript-eslint'

export const createSharedConfig = tsconfigRootDir =>
    tseslint.config(
        { ignores: ['dist/**', 'coverage/**'] },
        eslint.configs.recommended,
        {
            plugins: { sonarjs },
            rules: {
                complexity: ['error', 10],
                'max-depth': ['error', 3],
                'max-params': ['error', 4],
                'max-lines-per-function': ['error', { max: 40, skipBlankLines: true }],
                'sonarjs/cognitive-complexity': ['error', 15],
                'no-console': 'error',
                eqeqeq: 'error',
            },
        },
        {
            files: ['**/*.ts'],
            extends: [tseslint.configs.recommendedTypeChecked],
            languageOptions: { parserOptions: { projectService: true, tsconfigRootDir } },
            rules: {
                '@typescript-eslint/no-explicit-any': 'error',
                '@typescript-eslint/no-floating-promises': 'error',
            },
        },
        prettier,
    )
