import { HttpClient } from '@angular/common/http'
import { inject, Injectable } from '@angular/core'
import { Observable } from 'rxjs'
import { API_URL } from '../../core/api-url'
import {
    Negotiation,
    NegotiationAction,
    NegotiationPage,
    NegotiationResult,
    NegotiationStatus,
    Quote,
} from './negotiations.models'

const NEGOTIATIONS_URL = `${API_URL}/negotiations`

export interface NegotiationQuery {
    page: number
    pageSize: number
    status?: NegotiationStatus
}

@Injectable({ providedIn: 'root' })
export class NegotiationsService {
    private readonly http = inject(HttpClient)

    createQuote(invoiceIds: string[], key: string): Observable<Quote> {
        return this.http.post<Quote>(
            NEGOTIATIONS_URL,
            { invoiceIds },
            { headers: { 'Idempotency-Key': key } },
        )
    }

    listNegotiations({ status, ...page }: NegotiationQuery): Observable<NegotiationPage> {
        return this.http.get<NegotiationPage>(NEGOTIATIONS_URL, {
            params: status ? { ...page, status } : page,
        })
    }

    getNegotiation(id: string): Observable<Negotiation> {
        return this.http.get<Negotiation>(`${NEGOTIATIONS_URL}/${id}`)
    }

    requestAction(
        action: NegotiationAction | 'confirm',
        id: string,
        key: string,
    ): Observable<NegotiationResult> {
        return this.http.post<NegotiationResult>(`${NEGOTIATIONS_URL}/${id}/${action}`, null, {
            headers: { 'Idempotency-Key': key },
        })
    }
}
