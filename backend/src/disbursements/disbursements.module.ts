import { Module } from '@nestjs/common'
import { InvoicesModule } from '../invoices/invoices.module'
import { NegotiationsModule } from '../negotiations/negotiations.module'
import { TreasuryModule } from '../treasury/treasury.module'
import { DisbursementPoller } from './disbursement-poller'
import { DisbursementResultsService } from './disbursement-results.service'
import { DisbursementsService } from './disbursements.service'
import { OutboxService } from './outbox.service'
import { StuckNegotiationDetector } from './stuck-negotiation-detector'

@Module({
    imports: [InvoicesModule, NegotiationsModule, TreasuryModule],
    providers: [
        DisbursementPoller,
        DisbursementsService,
        DisbursementResultsService,
        OutboxService,
        StuckNegotiationDetector,
    ],
})
export class DisbursementsModule {}
