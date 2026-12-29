import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { UpdateProfileCommand } from './commands/update-profile.command';
import { ProfileController } from './profile.controller';
import { GetProfileQuery } from './queries/get-profile.query';

@Module({
  imports: [AuthModule, VehiclesModule],
  controllers: [ProfileController],
  providers: [GetProfileQuery, UpdateProfileCommand],
})
export class ProfileModule {}
