import { describe, expect, it } from 'vitest'
import { getErrorMessage } from './api-error'

describe('getErrorMessage', () => {
    it('getErrorMessage_whenNegotiationIsNotCancellable_doesNotAssumeThatThePaymentStarted', () => {
        const message = getErrorMessage({
            code: 'NEGOTIATION_NOT_CANCELLABLE',
            message: '',
            details: [],
            correlationId: null,
        })

        expect(message).toBe('Ya no se puede cancelar. Revisa su estado actual.')
    })
})
