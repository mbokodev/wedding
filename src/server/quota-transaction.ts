import { db } from "@/server/db";
import type { Prisma } from "@/generated/prisma/client";

/** Retry concurrent quota operations so no allocation can spend the same places twice. */
export async function quotaTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(work, { isolationLevel: "Serializable" });
    } catch (error) {
      if (attempt >= 4 || !error || typeof error !== "object" || !("code" in error) || error.code !== "P2034") throw error;
    }
  }
}

export async function transferQuota(tx: Prisma.TransactionClient, parentId: string, amount: number) {
  const parent = await tx.user.findUniqueOrThrow({ where: { id: parentId } });
  const used = await tx.ticket.aggregate({ where: { createdById: parentId, status: { not: "CANCELLED" } }, _sum: { guestCount: true } });
  if (amount > 0 && (!parent.isActive || parent.quota === null || parent.quota - (used._sum.guestCount ?? 0) < amount)) {
    throw new Error("QUOTA_INSUFFICIENT");
  }
  await tx.user.update({ where: { id: parentId }, data: { quota: { decrement: amount } } });
}
