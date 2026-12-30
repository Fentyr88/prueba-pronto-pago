import { ApiError, getErrorMessage } from '../../core/api-error'
import { NegotiationStatus } from './negotiations.models'

export interface StatusText {
    title: string
    message: string
}

export const RESULT_TEXTS: Record<Exclude<NegotiationStatus, 'QUOTED' | 'EXPIRED'>, StatusText> = {
    CONFIRMED: {
        title: 'Negociación confirmada',
        message: 'El cupo y las facturas quedaron reservados. El pago sale en la fecha valor.',
    },
    DISBURSING: { title: 'Negociación confirmada', message: 'El pago está en proceso.' },
    DISBURSED: { title: 'Negociación confirmada', message: 'El pago ya se realizó.' },
    DISBURSEMENT_FAILED: {
        title: 'Negociación confirmada',
        message: 'El pago no se pudo completar. El banco la está revisando.',
    },
    CANCELLED: {
        title: 'Negociación cancelada',
        message: 'El cupo y las facturas quedaron libres.',
    },
    CLOSED: {
        title: 'Negociación cerrada',
        message: 'No se realizó el pago. El cupo y las facturas quedaron libres.',
    },
}

const PENDING_CODES = ['REQUEST_IN_PROGRESS', 'TOO_MANY_REQUESTS', 'SERVICE_UNAVAILABLE']

export const getUnresolvedText = (error: ApiError): StatusText =>
    PENDING_CODES.includes(error.code)
        ? { title: 'La confirmación no ha terminado', message: getErrorMessage(error) }
        : {
              title: 'Resultado desconocido',
              message:
                  'No recibimos la respuesta, y la confirmación pudo haber llegado. Consulta el estado o reintenta: no se confirmará dos veces.',
          }
