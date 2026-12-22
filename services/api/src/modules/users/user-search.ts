import { Prisma } from '@prisma/client';

/**
 * The part of the admin user search that matches free text. A single word matches an email, a mobile number, or a first
 * or last name; several words ("Asha Rao") must each match the first or the last name, in any order.
 */
export function freeTextWhere(text: string): Prisma.UserWhereInput {
  const query = text.trim();
  const words = query.split(/\s+/).filter(Boolean);
  const inName = (word: string): Prisma.UserWhereInput => ({
    profile: {
      is: {
        OR: [
          { firstName: { contains: word, mode: 'insensitive' } },
          { lastName: { contains: word, mode: 'insensitive' } },
        ],
      },
    },
  });
  return {
    OR: [
      { normalizedEmail: { contains: query.toLowerCase() } },
      { normalizedMobile: { contains: query } },
      { AND: words.map(inName) },
    ],
  };
}
