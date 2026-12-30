import { ValidationError } from '@nestjs/common'
import { DomainError } from './domain-error'
import { FieldErrorDetail } from './error-response.dto'

const toFieldDetails = (error: ValidationError, parentPath = ''): FieldErrorDetail[] => {
    const field = `${parentPath}${error.property}`
    const messages = Object.values(error.constraints ?? {})
    const nestedDetails = (error.children ?? []).flatMap(child =>
        toFieldDetails(child, `${field}.`),
    )
    return messages.length > 0 ? [{ field, messages }, ...nestedDetails] : nestedDetails
}

export const createValidationError = (errors: ValidationError[]): DomainError =>
    new DomainError(
        'VALIDATION_FAILED',
        errors.flatMap(error => toFieldDetails(error)),
    )
