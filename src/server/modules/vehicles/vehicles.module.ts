import { Module } from '@nestjs/common';
import { DeleteVehicleCommand } from './commands/delete-vehicle.command';
import { SaveVehicleIdentityCommand } from './commands/save-vehicle-identity.command';
import { UpdateVehicleCommand } from './commands/update-vehicle.command';
import { GetVehicleQuery } from './queries/get-vehicle.query';
import { HasVehicleQuery } from './queries/has-vehicle.query';
import { VehicleController } from './vehicles.controller';

@Module({
  controllers: [VehicleController],
  providers: [
    GetVehicleQuery,
    HasVehicleQuery,
    UpdateVehicleCommand,
    DeleteVehicleCommand,
    SaveVehicleIdentityCommand,
  ],
  exports: [
    GetVehicleQuery,
    HasVehicleQuery,
    UpdateVehicleCommand,
    DeleteVehicleCommand,
    SaveVehicleIdentityCommand,
  ],
})
export class VehiclesModule {}
