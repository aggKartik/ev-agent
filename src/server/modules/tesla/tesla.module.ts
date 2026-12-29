import { Module } from '@nestjs/common';
import { TeslaController } from './tesla.controller';

@Module({
  controllers: [TeslaController],
})
export class TeslaModule {}

export type { TeslaFleetDriver, TeslaFleetSnapshot } from './fleetReader';
export { readTeslaFleetForDriver, readTeslaFleetSnapshot } from './fleetReader';
