import { freeTextWhere } from '../user-search';

describe('freeTextWhere (admin user search)', () => {
  const name = (word: string) => ({
    profile: { is: { OR: [{ firstName: { contains: word, mode: 'insensitive' } }, { lastName: { contains: word, mode: 'insensitive' } }] } },
  });

  it('matches one word against email, mobile, first name or last name', () => {
    expect(freeTextWhere('Asha')).toEqual({
      OR: [{ normalizedEmail: { contains: 'asha' } }, { normalizedMobile: { contains: 'Asha' } }, { AND: [name('Asha')] }],
    });
  });

  it('needs every word of a full name to match a first or last name, so "Asha Rao" is found', () => {
    expect(freeTextWhere('  Asha   Rao ')).toEqual({
      OR: [
        { normalizedEmail: { contains: 'asha   rao' } },
        { normalizedMobile: { contains: 'Asha   Rao' } },
        { AND: [name('Asha'), name('Rao')] },
      ],
    });
  });

  it('still matches an email or a phone number typed whole', () => {
    const where = freeTextWhere('Asha@Example.test') as { OR: Array<Record<string, unknown>> };
    expect(where.OR[0]).toEqual({ normalizedEmail: { contains: 'asha@example.test' } });
  });
});
