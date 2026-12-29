import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { db } from '../database';

export interface Driver {
  userId: number;
  clerkUserId: string;
  db: typeof db;
}
export type DriverRequest = Request & { driver?: Driver };
export const PUBLIC_ROUTE = Symbol('public');
export const Public = () => SetMetadata(PUBLIC_ROUTE, true);

export const CurrentDriver = createParamDecorator(
  (_: unknown, context: ExecutionContext) => {
    const driver = context.switchToHttp().getRequest<DriverRequest>().driver;
    if (!driver) throw new UnauthorizedException();
    return driver;
  },
);
