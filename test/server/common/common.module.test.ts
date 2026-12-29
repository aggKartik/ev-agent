import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { Kysely } from 'kysely';
import { expect, it } from 'vitest';
import { CommonModule } from '#/server/common/common.module';
import { db } from '#/server/common/database';

it('provides the existing database pool under the Kysely class token', async () => {
  const module = await Test.createTestingModule({
    imports: [CommonModule],
  }).compile();

  expect(module.get(Kysely)).toBe(db);
  await module.close();
});
