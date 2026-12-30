export const captureOutput = (): string[] => {
    const writtenLines: string[] = []
    const captureLine = (chunk: string | Uint8Array): boolean => {
        writtenLines.push(chunk.toString())
        return true
    }
    jest.spyOn(process.stdout, 'write').mockImplementation(captureLine)
    jest.spyOn(process.stderr, 'write').mockImplementation(captureLine)
    return writtenLines
}
