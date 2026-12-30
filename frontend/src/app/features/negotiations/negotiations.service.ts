import { HttpClient } from '@angular/common/http'
import { inject, Injectable } from '@angular/core'
import { Observable } from 'rxjs'
import { API_URL } from '../../core/api-url'
import { ConfirmedNegotiation, Quote } from './negotiations.models'

const NEGOTIATIONS_URL = `${API_URL}/negotiations`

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

    getQuote(id: string): Observable<Quote> {
        return this.http.get<Quote>(`${NEGOTIATIONS_URL}/${id}`)
    }

    confirmQuote(id: string, key: string): Observable<ConfirmedNegotiation> {
        return this.http.post<ConfirmedNegotiation>(`${NEGOTIATIONS_URL}/${id}/confirm`, null, {
            headers: { 'Idempotency-Key': key },
        })
    }
}
