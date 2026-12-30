import { Module } from '@nestjs/common'
import { CreditLinesController } from './credit-lines.controller'
import { CreditLinesService } from './credit-lines.service'

@Module({ controllers: [CreditLinesController], providers: [CreditLinesService] })
export class CreditLinesModule {}
