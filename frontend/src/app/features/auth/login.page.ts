import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    inject,
    Injector,
    signal,
} from '@angular/core'
import { takeUntilDestroyed } from '@angular/core/rxjs-interop'
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms'
import { Router } from '@angular/router'
import { exhaustMap, Subject } from 'rxjs'
import { ApiError, getErrorMessage } from '../../core/api-error'
import { AsyncState, toAsyncState } from '../../core/async-state'
import { HOME_BY_ROLE } from '../../core/role.guard'
import { LoginResponse, SessionService } from '../../core/session.service'
import { AuthService, Credentials } from './auth.service'
import { EMAIL_PATTERN, PASSWORD_PATTERN } from './credential-patterns'

const FIELD_MESSAGES: Record<keyof Credentials, { required: string; pattern: string }> = {
    email: {
        required: 'Escribe tu correo.',
        pattern: 'Escribe un correo válido, como nombre@empresa.com.',
    },
    password: {
        required: 'Escribe tu contraseña.',
        pattern: 'La contraseña tiene máximo 128 caracteres, sin caracteres de control.',
    },
}

@Component({
    selector: 'app-login-page',
    imports: [ReactiveFormsModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './login.page.html',
})
export class LoginPage {
    protected readonly session = inject(SessionService)
    private readonly authService = inject(AuthService)
    private readonly router = inject(Router)
    private readonly injector = inject(Injector)
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef)
    private readonly submissions = new Subject<Credentials>()

    protected readonly getErrorMessage = getErrorMessage
    protected readonly state = signal<AsyncState<LoginResponse>>({ status: 'idle' })
    protected readonly form = inject(NonNullableFormBuilder).group({
        email: ['', Validators.pattern(EMAIL_PATTERN)],
        password: ['', Validators.pattern(PASSWORD_PATTERN)],
    })

    constructor() {
        this.submissions
            .pipe(
                exhaustMap(credentials => this.authService.login(credentials).pipe(toAsyncState)),
                takeUntilDestroyed(),
            )
            .subscribe(state => this.applyState(state))
    }

    protected submit(): void {
        this.form.markAllAsTouched()
        if (this.form.valid) {
            this.submissions.next(this.form.getRawValue())
        } else {
            afterNextRender(() => this.focusFirstInvalidField(), { injector: this.injector })
        }
    }

    protected getFieldError(field: keyof Credentials): string | null {
        const { touched, errors } = this.form.controls[field]
        if (!touched || !errors) {
            return null
        }
        return errors['required'] ? FIELD_MESSAGES[field].required : FIELD_MESSAGES[field].pattern
    }

    private focusFirstInvalidField(): void {
        this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    }

    private applyState(state: AsyncState<LoginResponse>): void {
        this.state.set(state)
        if (state.status === 'success') {
            this.session.start(state.value)
            void this.router.navigateByUrl(HOME_BY_ROLE[state.value.user.role])
        } else if (state.status === 'error') {
            this.showRejectedFields(state.error)
        }
    }

    private showRejectedFields({ details }: ApiError): void {
        for (const detail of details) {
            if ('field' in detail) {
                this.form.get(detail.field)?.setErrors({ pattern: true })
            }
        }
    }
}
