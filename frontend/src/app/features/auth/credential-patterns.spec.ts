import { describe, expect, it } from 'vitest'
import * as backendPatterns from '../../../../../backend/src/auth/credential-patterns'
import { EMAIL_PATTERN, PASSWORD_PATTERN } from './credential-patterns'

describe('credential patterns', () => {
    it('patterns_comparedWithBackend_areTheSame', () => {
        expect(EMAIL_PATTERN).toEqual(backendPatterns.EMAIL_PATTERN)
        expect(PASSWORD_PATTERN).toEqual(backendPatterns.PASSWORD_PATTERN)
    })
})
