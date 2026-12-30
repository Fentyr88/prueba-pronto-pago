import { HttpClient } from '@angular/common/http'
import { inject, Injectable } from '@angular/core'
import { Observable } from 'rxjs'
import { API_URL } from '../../core/api-url'
import { LoginResponse } from '../../core/session.service'

export interface Credentials {
    email: string
    password: string
}

@Injectable({ providedIn: 'root' })
export class AuthService {
    private readonly http = inject(HttpClient)

    login(credentials: Credentials): Observable<LoginResponse> {
        return this.http.post<LoginResponse>(`${API_URL}/auth/login`, credentials)
    }
}
