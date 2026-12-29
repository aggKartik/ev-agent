import { Module } from '@nestjs/common';
import { AddressesController } from './addresses.controller';
import { LookUpAddressQuery } from './queries/look-up-address.query';
import { SuggestAddressesQuery } from './queries/suggest-addresses.query';

@Module({
  controllers: [AddressesController],
  providers: [SuggestAddressesQuery, LookUpAddressQuery],
})
export class AddressesModule {}
