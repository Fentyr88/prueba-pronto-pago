import { Module } from '@nestjs/common'
import { CreditLinesModule } from '../credit-lines/credit-lines.module'
import { InvoicesModule } from '../invoices/invoices.module'
import { NegotiationQueriesService } from './negotiation-queries.service'
import { NegotiationTransitionsService } from './negotiation-transitions.service'
import { NegotiationsController } from './negotiations.controller'
import { NegotiationsService } from './negotiations.service'
import { QuoteExpiryService } from './quote-expiry.service'

@Module({
    imports: [InvoicesModule, CreditLinesModule],
    controllers: [NegotiationsController],
    providers: [
        NegotiationsService,
        NegotiationTransitionsService,
        NegotiationQueriesService,
        QuoteExpiryService,
    ],
    exports: [NegotiationTransitionsService],
})
export class NegotiationsModule {}
