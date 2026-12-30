import { ApiError, getErrorMessage } from '../../core/api-error'
import { NegotiationAction, NegotiationStatus, TimelineEvent } from './negotiations.models'

export interface StatusText {
    title: string
    message: string
}

export const STATUS_TEXTS: Record<NegotiationStatus, StatusText> = {
    QUOTED: { title: 'Cotizada', message: 'Falta confirmarla. No hay nada reservado.' },
    EXPIRED: { title: 'Vencida', message: 'Venció sin confirmarse. No se reservó nada.' },
    CONFIRMED: {
        title: 'Confirmada',
        message: 'El cupo y las facturas quedaron reservados. El pago sale en la fecha valor.',
    },
    DISBURSING: { title: 'Pago en proceso', message: 'Tesorería está haciendo el pago.' },
    DISBURSED: { title: 'Pagada', message: 'El pago ya se realizó.' },
    DISBURSEMENT_FAILED: {
        title: 'Pago fallido',
        message:
            'El pago no se pudo completar. El cupo y las facturas siguen reservados hasta que el banco lo reintente o cierre la negociación.',
    },
    CANCELLED: { title: 'Cancelada', message: 'El cupo y las facturas quedaron libres.' },
    CLOSED: {
        title: 'Cerrada',
        message: 'No se realizó el pago. El cupo y las facturas quedaron libres.',
    },
}

export const ACTION_LABELS: Record<NegotiationAction, string> = {
    cancel: 'Cancelar negociación',
    retry: 'Reintentar pago',
    close: 'Cerrar negociación',
}

export const CONFIRMATION_TEXTS: Record<Exclude<NegotiationAction, 'retry'>, StatusText> = {
    cancel: {
        title: '¿Cancelar la negociación?',
        message:
            'No se hará el pago, y el cupo y las facturas quedarán libres. No se puede deshacer.',
    },
    close: {
        title: '¿Cerrar la negociación?',
        message: 'No se pagará, y el cupo y las facturas quedarán libres. No se puede deshacer.',
    },
}

const REQUEST_NAMES: Record<NegotiationAction | 'confirm', string> = {
    confirm: 'confirmar la negociación',
    cancel: 'cancelar la negociación',
    retry: 'reintentar el pago',
    close: 'cerrar la negociación',
}
const PENDING_CODES = ['REQUEST_IN_PROGRESS', 'TOO_MANY_REQUESTS', 'SERVICE_UNAVAILABLE']

export const getUnresolvedText = (
    action: NegotiationAction | 'confirm',
    error: ApiError,
): StatusText =>
    PENDING_CODES.includes(error.code)
        ? {
              title: 'La solicitud no ha terminado',
              message: `Pediste ${REQUEST_NAMES[action]}. ${getErrorMessage(error)}`,
          }
        : {
              title: 'Resultado desconocido',
              message: `Pediste ${REQUEST_NAMES[action]} y no recibimos la respuesta, pero pudo haber llegado. Consulta el estado o reintenta: no se hará dos veces.`,
          }

export const getUnchangedText = (action: NegotiationAction | 'confirm'): StatusText => ({
    title: 'Todavía no hay cambios',
    message: `Tu solicitud de ${REQUEST_NAMES[action]} puede seguir en camino. Si sigues, podría aplicarse después.`,
})

const EVENT_TEXTS: Record<TimelineEvent['type'], string> = {
    QUOTED: 'Se creó la cotización.',
    EXPIRED: 'La cotización venció sin confirmarse.',
    CONFIRMED: 'Se confirmó la negociación. El cupo y las facturas quedaron reservados.',
    DISBURSING: 'Empezó el pago.',
    DISBURSED: 'El pago quedó registrado.',
    DISBURSEMENT_FAILED: 'No se pudo completar el pago. El cupo y las facturas siguen reservados.',
    CANCELLED: 'Se canceló la negociación. El cupo y las facturas quedaron libres.',
    CLOSED: 'Se cerró la negociación sin pago. El cupo y las facturas quedaron libres.',
    PAYMENT_TRANSIENT_ERROR: 'Tesorería tuvo un error temporal.',
    PAYMENT_REJECTED: 'Tesorería rechazó el pago de forma definitiva.',
    PAYMENT_RESULT_UNKNOWN: 'Tesorería no respondió: no se sabe si el pago se hizo.',
    LOOKUP_PAID: 'Se consultó a tesorería: el pago sí se había hecho. No se pagó otra vez.',
    LOOKUP_NOT_PAID: 'Se consultó a tesorería: el pago no se había hecho.',
    LOOKUP_UNANSWERED:
        'Se consultó a tesorería y no respondió: sigue sin saberse si el pago se hizo.',
}
const SYSTEM_ACTOR = 'SYSTEM'

export const getEventText = ({ type, fromStatus }: TimelineEvent): string =>
    type === 'DISBURSING' && fromStatus === 'DISBURSEMENT_FAILED'
        ? 'Se pidió reintentar el pago.'
        : EVENT_TEXTS[type]

export const getEventAuthor = ({ actor, fromStatus }: TimelineEvent): string => {
    if (actor === SYSTEM_ACTOR) {
        return 'Sistema'
    }
    return fromStatus === 'DISBURSEMENT_FAILED' ? 'Operador del banco' : 'Proveedor'
}
