import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

interface CommandResult {
    exitCode: number | null
    output: string
}

export const runCommand = (name: string, ...parameters: string[]): Promise<CommandResult> =>
    new Promise((finish, fail) => {
        const child = spawn(
            process.execPath,
            ['--import', 'tsx', `src/commands/${name}.ts`, ...parameters],
            { cwd: resolve(__dirname, '../..') },
        )
        let output = ''
        const appendOutput = (chunk: Buffer): void => {
            output += chunk.toString()
        }
        child.stdout.on('data', appendOutput)
        child.stderr.on('data', appendOutput)
        child.on('error', fail)
        child.on('close', exitCode => finish({ exitCode, output }))
    })
