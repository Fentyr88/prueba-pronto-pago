import { plainToInstance } from 'class-transformer'
import { ValidationError, validateSync } from 'class-validator'
import { EnvironmentVariables } from './environment-variables'

const isNotBlank = ([, value]: [string, string | undefined]): boolean =>
    value !== undefined && value.trim() !== ''

const describeProblem = ({ property, value, constraints = {} }: ValidationError): string =>
    value === undefined ? `${property} is required` : (Object.values(constraints)[0] ?? property)

export const validateEnvironment = (environment: NodeJS.ProcessEnv): EnvironmentVariables => {
    const definedVariables = Object.fromEntries(Object.entries(environment).filter(isNotBlank))
    const configuration = plainToInstance(EnvironmentVariables, definedVariables, {
        exposeDefaultValues: true,
    })
    const problems = validateSync(configuration).map(describeProblem)

    if (problems.length > 0) {
        throw new Error(`Invalid configuration. ${problems.join('. ')}.`)
    }
    return configuration
}
