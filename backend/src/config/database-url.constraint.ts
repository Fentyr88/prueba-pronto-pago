import { ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator'

const POSTGRESQL_PROTOCOLS = ['postgresql:', 'postgres:']

@ValidatorConstraint({ name: 'databaseUrl' })
export class DatabaseUrlConstraint implements ValidatorConstraintInterface {
    validate(value: unknown): boolean {
        if (typeof value !== 'string' || !URL.canParse(value)) {
            return false
        }
        const { protocol, hostname, pathname } = new URL(value)
        return POSTGRESQL_PROTOCOLS.includes(protocol) && hostname !== '' && pathname.length > 1
    }

    defaultMessage(): string {
        return '$property must be a PostgreSQL URL with host and database name'
    }
}
