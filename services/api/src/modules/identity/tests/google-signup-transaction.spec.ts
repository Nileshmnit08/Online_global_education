import type { PrismaService } from '../../../database/prisma.service';
import { GOOGLE_SIGNUP_TRANSACTION_OPTIONS, IdentityRepository } from '../identity.repository';

describe('Google sign-up transaction limit (EDU-GOOGLE-CALLBACK-004)', () => {
  it('raises the 5 s Prisma default, which a cross-region database can exceed', async () => {
    const $transaction = jest.fn(async () => ({ id: 'u1' }));
    const repository = new IdentityRepository({ $transaction } as unknown as PrismaService);

    await repository.createGoogleUserWithProvider({
      email: 'new@example.test',
      normalizedEmail: 'new@example.test',
      providerCode: 'GOOGLE',
      providerSubject: 'sub-1',
      emailVerified: true,
      roleCodes: ['STUDENT'],
      firstName: 'New',
      lastName: null,
      displayName: null,
    });

    expect($transaction).toHaveBeenCalledWith(expect.any(Function), GOOGLE_SIGNUP_TRANSACTION_OPTIONS);
    expect(GOOGLE_SIGNUP_TRANSACTION_OPTIONS.timeout).toBeGreaterThanOrEqual(20_000);
  });
});
