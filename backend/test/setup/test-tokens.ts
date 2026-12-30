import { randomUUID } from 'node:crypto'
import { JwtService, JwtSignOptions } from '@nestjs/jwt'
import { TOKEN_AUDIENCE, TOKEN_ISSUER } from '../../src/auth/token.service'
import { TEST_JWT_SECRET } from './test-application'

const SUPPLIER_CLAIMS = { role: 'SUPPLIER', supplierId: 'S-001' }
const OPERATOR_CLAIMS = { role: 'OPERATOR', supplierId: null }

const signToken = (claims: object, options: JwtSignOptions): string =>
    new JwtService().sign(claims, {
        secret: TEST_JWT_SECRET,
        algorithm: 'HS256',
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
        expiresIn: 60,
        subject: randomUUID(),
        ...options,
    })

export const signSupplierToken = (options: JwtSignOptions = {}): string =>
    signToken(SUPPLIER_CLAIMS, options)

export const signOperatorToken = (options: JwtSignOptions = {}): string =>
    signToken(OPERATOR_CLAIMS, options)

export const signTokenWithClaims = (claims: object, options: JwtSignOptions = {}): string =>
    signToken(claims, options)

const encodeSegment = (content: object): string =>
    Buffer.from(JSON.stringify(content)).toString('base64url')

const decodeSegment = (segment: string): object =>
    JSON.parse(Buffer.from(segment, 'base64url').toString()) as object

export const changeTokenRole = (token: string): string => {
    const [header = '', claims = '', signature = ''] = token.split('.')
    return [
        header,
        encodeSegment({ ...decodeSegment(claims), ...OPERATOR_CLAIMS }),
        signature,
    ].join('.')
}

export const removeTokenSignature = (token: string): string => {
    const [, claims = ''] = token.split('.')
    return [encodeSegment({ alg: 'none', typ: 'JWT' }), claims, ''].join('.')
}
