import { Prisma } from '@prisma/client'

export interface TreasuryPaymentRequest {
    reference: string
    amount: Prisma.Decimal
}

export abstract class TreasuryGateway {
    abstract pay(request: TreasuryPaymentRequest): Promise<string>
    abstract findPaymentId(reference: string): Promise<string | null>
}
