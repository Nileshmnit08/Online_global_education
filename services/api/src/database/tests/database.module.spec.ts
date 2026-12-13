// Counts real PrismaClient constructions across the whole application graph. No database is contacted:
// SKIP_DB_CONNECT stops the eager connect and the URL points at a closed port.
process.env.SKIP_DB_CONNECT = 'true';
process.env.DATABASE_URL = 'postgresql://diag:diag@127.0.0.1:1/diag?connection_limit=1';
process.env.JWT_ACCESS_SECRET ??= 'unit-test-only-access-secret-0123456789abcdef';
process.env.JWT_REFRESH_SECRET ??= 'unit-test-only-refresh-secret-0123456789abcdef';

const counter = { constructed: 0 };
jest.mock('@prisma/client', () => {
  const actual = jest.requireActual('@prisma/client');
  class CountingPrismaClient extends actual.PrismaClient {
    constructor(...args: unknown[]) {
      super(...args);
      counter.constructed += 1;
    }
  }
  return { ...actual, PrismaClient: CountingPrismaClient };
});

import { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module';
import { PrismaService } from '../prisma.service';

interface Wrapper {
  instance?: Record<string, unknown>;
}
interface Container {
  getModules(): Map<string, { providers: Map<unknown, Wrapper> }>;
}

function allProviderInstances(app: INestApplicationContext): Record<string, unknown>[] {
  const container = (app as unknown as { container: Container }).container;
  const found: Record<string, unknown>[] = [];
  for (const module of container.getModules().values()) {
    for (const wrapper of module.providers.values()) {
      if (wrapper.instance && typeof wrapper.instance === 'object') found.push(wrapper.instance);
    }
  }
  return found;
}

describe('DatabaseModule: one shared PrismaService', () => {
  let app: INestApplicationContext;

  beforeAll(async () => {
    counter.constructed = 0;
    app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  });

  afterAll(async () => {
    await app.close();
  });

  it('constructs exactly one PrismaClient for the whole application', () => {
    expect(counter.constructed).toBe(1);
  });

  it('gives every consumer the same instance', () => {
    const shared = app.get(PrismaService, { strict: false });
    const consumers = allProviderInstances(app).filter((p) => p.prisma !== undefined);
    // Repositories across the identity, users, academic, tutors, students, parents, ... modules.
    expect(consumers.length).toBeGreaterThanOrEqual(15);
    for (const consumer of consumers) expect(consumer.prisma).toBe(shared);
  });

  it('has a single PrismaService provider in the module graph', () => {
    const container = (app as unknown as { container: Container }).container;
    const owners = [...container.getModules().values()].filter((m) =>
      [...m.providers.values()].some((w) => w.instance instanceof PrismaService),
    );
    expect(owners).toHaveLength(1);
  });
});

describe('PrismaService lifecycle', () => {
  const connect = jest.spyOn(PrismaService.prototype, '$connect');
  const disconnect = jest.spyOn(PrismaService.prototype, '$disconnect');
  const original = { skip: process.env.SKIP_DB_CONNECT };

  beforeEach(() => {
    connect.mockReset().mockResolvedValue();
    disconnect.mockReset().mockResolvedValue();
    delete process.env.SKIP_DB_CONNECT;
  });
  afterEach(() => {
    process.env.SKIP_DB_CONNECT = original.skip;
  });

  it('connects once on startup and disconnects once on shutdown', async () => {
    const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    expect(connect).toHaveBeenCalledTimes(1);
    await app.close();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('does not connect again when initialised twice', async () => {
    const prisma = new PrismaService();
    await prisma.onModuleInit();
    await prisma.onModuleInit();
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('logs a failed connection with its code and sanitized message, and starts anyway', async () => {
    const failure = Object.assign(new Error(`Can't reach database server at \`db.example.supabase.co:6543\` ${process.env.DATABASE_URL}`), {
      name: 'PrismaClientInitializationError',
      errorCode: 'P1001',
    });
    connect.mockRejectedValue(failure);
    const prisma = new PrismaService();
    const logged: string[] = [];
    jest.spyOn((prisma as unknown as { logger: { error(m: string): void } }).logger, 'error').mockImplementation((m) => {
      logged.push(String(m));
    });
    await expect(prisma.onModuleInit()).resolves.toBeUndefined();
    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain('code=P1001');
    expect(logged[0]).toContain('category=network');
    expect(logged[0]).toContain('name=PrismaClientInitializationError');
    expect(logged[0]).not.toMatch(/diag:diag|127\.0\.0\.1|postgresql:\/\//);
  });

  it('reports a failed connectivity check as false and logs the diagnosis', async () => {
    const prisma = new PrismaService();
    jest.spyOn(prisma, '$queryRaw').mockRejectedValue(Object.assign(new Error('Authentication failed against database server'), { name: 'PrismaClientInitializationError', errorCode: 'P1000' }));
    const logged: string[] = [];
    jest.spyOn((prisma as unknown as { logger: { error(m: string): void } }).logger, 'error').mockImplementation((m) => {
      logged.push(String(m));
    });
    await expect(prisma.checkConnectivity()).resolves.toBe(false);
    expect(logged[0]).toContain('category=authentication');
    expect(logged[0]).toContain('code=P1000');
  });
});

describe('no independent PrismaClient outside DatabaseModule', () => {
  it('does not construct one anywhere in the source', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    const root = path.join(__dirname, '..', '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') && /new PrismaClient\(/.test(fs.readFileSync(full, 'utf8'))) {
          offenders.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });

  it('is provided by no module other than DatabaseModule', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    const root = path.join(__dirname, '..', '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.module.ts') && entry.name !== 'database.module.ts' && /PrismaService/.test(fs.readFileSync(full, 'utf8'))) {
          offenders.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
