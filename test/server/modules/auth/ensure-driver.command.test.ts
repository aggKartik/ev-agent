import { beforeEach, expect, it, vi } from 'vitest';
import { ClerkClient } from '#/server/modules/auth/clients/clerk.client';
import { EnsureDriverCommand } from '#/server/modules/auth/commands/ensure-driver.command';

const clerk = vi.hoisted(() => ({
  getUser: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock('@clerk/express', () => ({
  clerkClient: { users: clerk },
}));

type UserRow = {
  id: number;
  clerkUserId: string | null;
  email: string | null;
};

function fakeDb(
  rows: UserRow[],
  options?: { hideClaimedEmail?: boolean; failEmailInsertOnce?: boolean },
) {
  let nextId = rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
  let failEmailInsert = options?.failEmailInsertOnce === true;

  const selectUsers = () => {
    const filters: Array<(row: UserRow) => boolean> = [];
    let selectedEmail = false;
    const chain = {
      select: () => chain,
      where: (column: keyof UserRow, op: string, value: unknown) => {
        if (column === 'email') selectedEmail = true;
        filters.push((row) => {
          if (op === '=') return row[column] === value;
          if (op === 'is' && value === null) return row[column] === null;
          return true;
        });
        return chain;
      },
      executeTakeFirst: async () => {
        if (selectedEmail && options?.hideClaimedEmail) return undefined;
        const row = rows.find((candidate) =>
          filters.every((filter) => filter(candidate)),
        );
        return row ? { id: row.id } : undefined;
      },
      executeTakeFirstOrThrow: async () => {
        const row = rows.find((candidate) =>
          filters.every((filter) => filter(candidate)),
        );
        if (!row) throw new Error('missing user');
        return { id: row.id };
      },
    };
    return chain;
  };

  return {
    selectFrom: () => selectUsers(),
    updateTable: () => ({
      set: (values: Partial<UserRow>) => {
        const filters: Array<(row: UserRow) => boolean> = [];
        const chain = {
          where: (column: keyof UserRow, op: string, value: unknown) => {
            filters.push((row) => {
              if (op === '=') return row[column] === value;
              if (op === 'is' && value === null) return row[column] === null;
              return true;
            });
            return chain;
          },
          returning: () => chain,
          executeTakeFirst: async () => {
            const row = rows.find((candidate) =>
              filters.every((filter) => filter(candidate)),
            );
            if (!row) return undefined;
            Object.assign(row, values);
            return { id: row.id };
          },
        };
        return chain;
      },
    }),
    insertInto: () => ({
      values: (values: { clerkUserId: string; email?: string }) => ({
        onConflict: (
          build: (oc: {
            column: (name: string) => { doNothing: () => unknown };
          }) => unknown,
        ) => {
          build({
            column: () => ({ doNothing: () => undefined }),
          });
          return {
            execute: async () => {
              if (rows.some((row) => row.clerkUserId === values.clerkUserId)) {
                return;
              }
              if (values.email && failEmailInsert) {
                failEmailInsert = false;
                throw Object.assign(new Error('duplicate email'), {
                  code: '23505',
                  constraint: 'users_email_key',
                });
              }
              rows.push({
                id: nextId,
                clerkUserId: values.clerkUserId,
                email: values.email ?? null,
              });
              nextId += 1;
            },
          };
        },
      }),
    }),
  };
}

beforeEach(() => {
  clerk.getUser.mockReset();
  clerk.updateUser.mockReset();
});

it('returns an existing Clerk user without asking for email', async () => {
  const rows: UserRow[] = [{ id: 4, clerkUserId: 'user_a', email: null }];
  const command = new EnsureDriverCommand(
    fakeDb(rows) as never,
    new ClerkClient(),
  );
  await expect(command.execute({ clerkUserId: 'user_a' })).resolves.toEqual({
    id: 4,
  });
  expect(clerk.getUser).not.toHaveBeenCalled();
});

it('links an unlinked row that already owns the Clerk email', async () => {
  const rows: UserRow[] = [
    { id: 8, clerkUserId: null, email: 'driver@example.org' },
  ];
  clerk.getUser.mockResolvedValue({
    primaryEmailAddressId: 'primary',
    emailAddresses: [{ id: 'primary', emailAddress: 'driver@example.org' }],
  });
  const command = new EnsureDriverCommand(
    fakeDb(rows) as never,
    new ClerkClient(),
  );
  await expect(command.execute({ clerkUserId: 'user_b' })).resolves.toEqual({
    id: 8,
  });
  expect(rows[0]?.clerkUserId).toBe('user_b');
});

it('inserts a new user without email when that address is already owned', async () => {
  const rows: UserRow[] = [
    { id: 1, clerkUserId: 'other', email: 'taken@example.org' },
  ];
  const command = new EnsureDriverCommand(
    fakeDb(rows) as never,
    new ClerkClient(),
  );
  await expect(
    command.execute({
      clerkUserId: 'user_c',
      resolveEmail: async () => 'taken@example.org',
    }),
  ).resolves.toEqual({ id: 2 });
  expect(rows[1]).toEqual({
    id: 2,
    clerkUserId: 'user_c',
    email: null,
  });
});

it('retries insert without email after a unique email violation', async () => {
  const rows: UserRow[] = [];
  const command = new EnsureDriverCommand(
    fakeDb(rows, {
      hideClaimedEmail: true,
      failEmailInsertOnce: true,
    }) as never,
    new ClerkClient(),
  );
  await expect(
    command.execute({
      clerkUserId: 'user_f',
      resolveEmail: async () => 'race@example.org',
    }),
  ).resolves.toEqual({ id: 1 });
  expect(rows).toEqual([{ id: 1, clerkUserId: 'user_f', email: null }]);
});

it('reads the first Clerk email when the primary address is missing', async () => {
  clerk.getUser.mockResolvedValue({
    primaryEmailAddressId: null,
    emailAddresses: [{ id: 'other', emailAddress: 'fallback@example.org' }],
  });
  await expect(new ClerkClient().primaryEmail('user_d')).resolves.toBe(
    'fallback@example.org',
  );
});

it('returns null when Clerk cannot load the user for linking', async () => {
  clerk.getUser.mockRejectedValue(new Error('down'));
  await expect(new ClerkClient().primaryEmail('user_e')).resolves.toBeNull();
});
