import { ArgumentsHost, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GlobalExceptionFilter } from './global-exception.filter';

const answer = (error: unknown) => {
  let status = 0;
  let body: { error: { code: string; message: string } } | undefined;
  const response = { status: (s: number) => ((status = s), { json: (b: typeof body) => (body = b) }) };
  const request = { method: 'GET', url: '/api/v1/tutors/me/profile', headers: {} };
  new GlobalExceptionFilter().catch(error, { switchToHttp: () => ({ getResponse: () => response, getRequest: () => request }) } as unknown as ArgumentsHost);
  return { status, code: body?.error.code };
};
const known = (code: string) => new Prisma.PrismaClientKnownRequestError('Timed out fetching a new connection', { code, clientVersion: '5' });

describe('GlobalExceptionFilter', () => {
  it('says the database is unavailable when no connection can be had', () => {
    for (const code of ['P1001', 'P1017', 'P2024']) expect(answer(known(code))).toEqual({ status: 503, code: 'DATABASE_UNAVAILABLE' });
  });

  it('names every HTTP error by its own status, so a rate limit is not reported as a server error', () => {
    expect(answer(new HttpException('ThrottlerException: Too Many Requests', HttpStatus.TOO_MANY_REQUESTS))).toEqual({ status: 429, code: 'TOO_MANY_REQUESTS' });
    expect(answer(new ForbiddenException('no'))).toEqual({ status: 403, code: 'FORBIDDEN' });
  });

  it('keeps other database errors as unexplained server errors', () => {
    expect(answer(known('P2002'))).toEqual({ status: 500, code: 'INTERNAL_SERVER_ERROR' });
  });
});
