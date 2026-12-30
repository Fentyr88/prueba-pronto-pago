import { TestBed } from '@angular/core/testing'
import { beforeEach, expect, it } from 'vitest'
import { PendingIntent, PendingOperationService } from './pending-operation.service'

const CONFIRMATION: PendingIntent = { type: 'confirm', negotiationId: 'quote-1' }

beforeEach(() => {
    sessionStorage.clear()
})

it.each<{ next: PendingIntent }>([
    { next: { type: 'confirm', negotiationId: 'quote-2' } },
    { next: { type: 'cancel', negotiationId: 'quote-1', eventCount: 2 } },
    { next: { type: 'quote', invoiceIds: ['INV-001'] } },
])('start_whenAnotherIsUnresolved_refusesUntilItIsReleased ($next.type)', ({ next }) => {
    const pendingOperations = TestBed.inject(PendingOperationService)
    const key = pendingOperations.start(CONFIRMATION)

    expect(pendingOperations.start(next)).toBeNull()
    expect(pendingOperations.find()).toEqual({ ...CONFIRMATION, key })

    pendingOperations.release()
    expect(pendingOperations.start(CONFIRMATION)).toBe(key)
    expect(pendingOperations.start(next)).toBeNull()

    pendingOperations.release()
    expect(pendingOperations.start(next)).toEqual(expect.any(String))
    expect(pendingOperations.find()).toMatchObject(next)
})
