import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import request, { Response } from 'supertest'
import { signTokenWithClaims } from './test-tokens'

export interface SentRequest {
    supplierId?: string | null
    key?: string
    correlationId?: string
}

export interface QuoteBody {
    id: string
    expiresAt: string
}

export class NegotiationsClient {
    private constructor(
        private readonly app: NestExpressApplication,
        private readonly userIds: ReadonlyMap<string | null, string>,
    ) {}

    static async create(
        app: NestExpressApplication,
        prisma: PrismaClient,
    ): Promise<NegotiationsClient> {
        const users = await prisma.userAccount.findMany()
        return new NegotiationsClient(app, new Map(users.map(user => [user.supplierId, user.id])))
    }

    getUserId(supplierId: string | null): string | undefined {
        return this.userIds.get(supplierId)
    }

    async quote(invoiceIds: string[], options: SentRequest = {}): Promise<QuoteBody> {
        const response = await this.post('', { invoiceIds }, options)
        return response.body as QuoteBody
    }

    confirm(id: string, options: SentRequest = {}): Promise<Response> {
        return this.post(`/${id}/confirm`, {}, options)
    }

    cancel(id: string, options: SentRequest = {}): Promise<Response> {
        return this.post(`/${id}/cancel`, {}, options)
    }

    retry(id: string, options: SentRequest = {}): Promise<Response> {
        return this.post(`/${id}/retry`, {}, { supplierId: null, ...options })
    }

    close(id: string, options: SentRequest = {}): Promise<Response> {
        return this.post(`/${id}/close`, {}, { supplierId: null, ...options })
    }

    read(path: string, supplierId: string | null = 'S-001'): Promise<Response> {
        return Promise.resolve(
            request(this.app.getHttpServer())
                .get(`/api/negotiations${path}`)
                .set('Authorization', this.createAuthorization(supplierId)),
        )
    }

    post(
        path: string,
        body: object | undefined,
        { supplierId = 'S-001', key = randomUUID(), correlationId = randomUUID() }: SentRequest,
    ): Promise<Response> {
        return Promise.resolve(
            request(this.app.getHttpServer())
                .post(`/api/negotiations${path}`)
                .set('Authorization', this.createAuthorization(supplierId))
                .set('Idempotency-Key', key)
                .set('x-correlation-id', correlationId)
                .send(body),
        )
    }

    private createAuthorization(supplierId: string | null): string {
        const claims = { role: supplierId === null ? 'OPERATOR' : 'SUPPLIER', supplierId }
        return `Bearer ${signTokenWithClaims(claims, { subject: this.getUserId(supplierId) })}`
    }
}
