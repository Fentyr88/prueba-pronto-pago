import { randomBytes } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import request, { Response } from 'supertest'
import { AccessProbeController } from './setup/access-probe.controller'
import { createTestApplication } from './setup/test-application'
import {
    changeTokenRole,
    removeTokenSignature,
    signOperatorToken,
    signSupplierToken,
    signTokenWithClaims,
} from './setup/test-tokens'

describe('access control', () => {
    let app: NestExpressApplication

    const get = (route: string, authorization?: string): Promise<Response> => {
        const pendingRequest = request(app.getHttpServer()).get(`/api/access-probe/${route}`)
        return Promise.resolve(
            authorization ? pendingRequest.set('Authorization', authorization) : pendingRequest,
        )
    }

    const expectRejection = (response: Response, statusCode: number, code: string): void => {
        expect(response.status).toBe(statusCode)
        expect(response.body).toMatchObject({ statusCode, code, details: [] })
    }

    beforeAll(async () => {
        app = await createTestApplication({ controllers: [AccessProbeController] })
    })

    afterAll(() => app.close())

    it('request_whenTokenIsValid_identifiesTheUser', async () => {
        const token = signSupplierToken({ subject: '00000000-0000-4000-8000-000000000001' })

        const response = await get('supplier', `Bearer ${token}`)

        expect(response.status).toBe(200)
        expect(response.body).toEqual({
            id: '00000000-0000-4000-8000-000000000001',
            role: 'SUPPLIER',
            supplierId: 'S-001',
        })
    })

    it.each([
        ['isMissing', () => undefined],
        ['hasOtherScheme', () => `Basic ${signSupplierToken()}`],
        ['isNotAToken', () => 'Bearer not-a-token'],
        ['isExpired', () => `Bearer ${signSupplierToken({ expiresIn: -1 })}`],
        ['wasAltered', () => `Bearer ${changeTokenRole(signSupplierToken())}`],
        ['hasNoSignature', () => `Bearer ${removeTokenSignature(signSupplierToken())}`],
        ['hasOtherAlgorithm', () => `Bearer ${signSupplierToken({ algorithm: 'HS512' })}`],
        [
            'hasOtherSecret',
            () => `Bearer ${signSupplierToken({ secret: randomBytes(48).toString('base64url') })}`,
        ],
        ['hasOtherIssuer', () => `Bearer ${signSupplierToken({ issuer: 'other-issuer' })}`],
        ['hasOtherAudience', () => `Bearer ${signSupplierToken({ audience: 'other-audience' })}`],
        ['hasUnknownRole', () => `Bearer ${signTokenWithClaims({ role: 'ADMIN' })}`],
        ['isSupplierWithoutId', () => `Bearer ${signTokenWithClaims({ role: 'SUPPLIER' })}`],
    ])('request_whenToken_%s_isUnauthenticated', async (_scenario, createAuthorization) => {
        const [supplierResponse, operatorResponse] = await Promise.all([
            get('supplier', createAuthorization()),
            get('operator', createAuthorization()),
        ])

        expectRejection(supplierResponse, 401, 'UNAUTHENTICATED')
        expectRejection(operatorResponse, 401, 'UNAUTHENTICATED')
    })

    it('request_whenRoleIsWrong_isForbidden', async () => {
        const [supplierResponse, operatorResponse] = await Promise.all([
            get('operator', `Bearer ${signSupplierToken()}`),
            get('supplier', `Bearer ${signOperatorToken()}`),
        ])

        expectRejection(supplierResponse, 403, 'FORBIDDEN')
        expectRejection(operatorResponse, 403, 'FORBIDDEN')
    })

    it('request_whenRouteAllowsBothRoles_acceptsBoth', async () => {
        const responses = await Promise.all([
            get('both', `Bearer ${signSupplierToken()}`),
            get('both', `Bearer ${signOperatorToken()}`),
        ])

        expect(responses.map(response => response.status)).toEqual([200, 200])
    })

    it('request_whenRouteDeclaresNothing_staysClosed', async () => {
        const responses = await Promise.all([
            get('undeclared'),
            get('undeclared', `Bearer ${signSupplierToken()}`),
            get('undeclared', `Bearer ${signOperatorToken()}`),
        ])

        expect(responses.map(response => response.status)).toEqual([401, 403, 403])
    })
})
