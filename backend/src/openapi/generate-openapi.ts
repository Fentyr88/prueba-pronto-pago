import 'reflect-metadata'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { NestFactory } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { AppModule } from '../app.module'
import { API_PREFIX } from '../app.setup'

const OUTPUT_FILE = resolve(__dirname, '../../../docs/openapi.json')
const INDENTATION = 4

const generateOpenApi = async (): Promise<void> => {
    const app = await NestFactory.create(AppModule, {
        abortOnError: false,
        logger: ['error'],
        preview: true,
    })
    app.setGlobalPrefix(API_PREFIX)
    const description = new DocumentBuilder()
        .setTitle('Early Invoice Payment API')
        .setVersion('1.0')
        .addBearerAuth()
        .addSecurityRequirements('bearer')
        .build()
    const document = SwaggerModule.createDocument(app, description)

    await mkdir(dirname(OUTPUT_FILE), { recursive: true })
    await writeFile(OUTPUT_FILE, `${JSON.stringify(document, null, INDENTATION)}\n`)
}

generateOpenApi().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Generation failed'}\n`)
    process.exitCode = 1
})
