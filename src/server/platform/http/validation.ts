import {
  type PipeTransform,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ZodType } from 'zod';

export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}
  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success)
      throw new UnprocessableEntityException('Invalid request data.');
    return result.data;
  }
}
