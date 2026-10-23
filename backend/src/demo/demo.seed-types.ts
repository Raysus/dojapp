import type { Prisma } from '@prisma/client';

export type DemoSeedDb = Prisma.TransactionClient;

/** Calendar-day arithmetic for Prisma @db.Date, independent of the host's DST. */
export const demoDayOffset = (value: Date, days: number) =>
  new Date(
    Date.UTC(
      value.getUTCFullYear(),
      value.getUTCMonth(),
      value.getUTCDate() + days,
    ),
  );

export type DemoSeedContext = {
  dojoId: string;
  professorId: string;
  guardianId: string;
  now: Date;
  today: Date;
  period: string;
  grades: Array<{ id: string; name: string }>;
  students: Array<{
    id: string;
    handle: string;
    name: string;
    grade: number;
    kids: boolean;
  }>;
  slots: Array<{
    id: string;
    key: string;
    weekday: number;
    startTime: string;
    endTime: string;
    name: string;
    kids: boolean | null;
  }>;
};
