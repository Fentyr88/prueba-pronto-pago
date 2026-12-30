import { HttpClient } from '@angular/common/http'
import { inject, Injectable } from '@angular/core'
import { Observable } from 'rxjs'
import { API_URL } from '../../core/api-url'
import { CreditLine, InvoicePage } from './invoices.models'

@Injectable({ providedIn: 'root' })
export class InvoicesService {
    private readonly http = inject(HttpClient)

    listInvoices(page: number, pageSize: number): Observable<InvoicePage> {
        return this.http.get<InvoicePage>(`${API_URL}/invoices`, { params: { page, pageSize } })
    }

    getCreditLine(payerId: string): Observable<CreditLine> {
        return this.http.get<CreditLine>(`${API_URL}/credit-lines/${payerId}`)
    }
}
