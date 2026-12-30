import { Module } from '@nestjs/common'
import { CreditLinesModule } from '../credit-lines/credit-lines.module'
import { InvoicesModule } from '../invoices/invoices.module'
import { NegotiationsController } from './negotiations.controller'
import { NegotiationsService } from './negotiations.service'

@Module({
    imports: [InvoicesModule, CreditLinesModule],
    controllers: [NegotiationsController],
    providers: [NegotiationsService],
})
export class NegotiationsModule {}
