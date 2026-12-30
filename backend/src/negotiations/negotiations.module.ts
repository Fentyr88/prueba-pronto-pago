import { Module } from '@nestjs/common'
import { InvoicesModule } from '../invoices/invoices.module'
import { NegotiationsController } from './negotiations.controller'
import { NegotiationsService } from './negotiations.service'

@Module({
    imports: [InvoicesModule],
    controllers: [NegotiationsController],
    providers: [NegotiationsService],
})
export class NegotiationsModule {}
