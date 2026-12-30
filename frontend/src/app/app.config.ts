import { registerLocaleData } from '@angular/common'
import { provideHttpClient, withInterceptors } from '@angular/common/http'
import localeEsCo from '@angular/common/locales/es-CO'
import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core'
import { provideRouter, withComponentInputBinding } from '@angular/router'
import { routes } from './app.routes'
import { errorInterceptor } from './core/error.interceptor'
import { requestHeadersInterceptor } from './core/request-headers.interceptor'

registerLocaleData(localeEsCo)

export const appConfig: ApplicationConfig = {
    providers: [
        provideBrowserGlobalErrorListeners(),
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors([requestHeadersInterceptor, errorInterceptor])),
        { provide: LOCALE_ID, useValue: 'es-CO' },
    ],
}
