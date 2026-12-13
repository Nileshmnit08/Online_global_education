// Trigger @prisma/client's one-time .env auto-loading before clearing JWT env vars
// so local .env secrets do not override ConfigModule.forRoot({ load }) in tests.
import '@prisma/client';

delete process.env.JWT_ACCESS_SECRET;
delete process.env.JWT_REFRESH_SECRET;
