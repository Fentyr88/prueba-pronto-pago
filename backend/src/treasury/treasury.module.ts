import { Module } from '@nestjs/common'
import { SimulatedTreasury } from './simulated-treasury'
import { TreasuryCallsService } from './treasury-calls.service'
import { TreasuryGateway } from './treasury.gateway'

@Module({
    providers: [{ provide: TreasuryGateway, useClass: SimulatedTreasury }, TreasuryCallsService],
    exports: [TreasuryCallsService],
})
export class TreasuryModule {}
