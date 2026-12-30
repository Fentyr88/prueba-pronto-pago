export class TimeoutError extends Error {
    override readonly name = 'TimeoutError'
}

export const withTimeout = async <T>(
    operation: Promise<T>,
    timeoutMilliseconds: number,
): Promise<T> => {
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
            reject(new TimeoutError(`No answer in ${timeoutMilliseconds} ms.`))
        }, timeoutMilliseconds)
    })
    try {
        return await Promise.race([operation, timeout])
    } finally {
        clearTimeout(timer)
    }
}
