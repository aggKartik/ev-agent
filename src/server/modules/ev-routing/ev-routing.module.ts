import { Module } from '@nestjs/common';
import { GetEvRouteQuery } from './queries/get-ev-route.query';

@Module({
  providers: [GetEvRouteQuery],
  exports: [GetEvRouteQuery],
})
export class EvRoutingModule {}
