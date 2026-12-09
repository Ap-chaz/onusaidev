import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** One client per process. Reused across tsx watch reloads in development. */
export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    // Prisma's own console logger writes unstructured lines outside Pino. Errors are handled
    // and logged by the request layer with a request id and redaction instead.
    log: [],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
