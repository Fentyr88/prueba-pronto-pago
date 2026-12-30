import { Module } from '@nestjs/common'
import { SimulatedTreasury } from './simulated-treasury'
import { TreasuryGateway } from './treasury.gateway'

@Module({
    providers: [{ provide: TreasuryGateway, useClass: SimulatedTreasury }],
    exports: [TreasuryGateway],
})
export class TreasuryModule {}
