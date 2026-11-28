"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { requireUserOrThrow } from "@/server/auth/guards";
import { hashPassword } from "@/server/auth/password";
import { revokeUserSessions } from "@/server/auth/session";
import { quotaTransaction, transferQuota } from "@/server/quota-transaction";
import {
  createUserSchema,
  updateUserSchema,
  normalizeUserInput,
} from "@/validations/users";

export type UserActionState = {
  error: string | null;
};

/** Violation de contrainte unique Prisma (email ou téléphone déjà pris). */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

const UNIQUE_ERROR = "Cet email ou ce numéro de téléphone est déjà utilisé.";

function formValues(formData: FormData) {
  return {
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    phone: formData.get("phone") ?? "",
    role: formData.get("role"),
    quota: formData.get("quota") ?? "",
    password: formData.get("password"),
  };
}

/** Création avec transfert de quota pour les ADMIN. */
export async function createUser(
  _prevState: UserActionState,
  formData: FormData
): Promise<UserActionState> {
  const currentUser = await requireUserOrThrow(["SUPER_ADMIN", "ADMIN"]);

  const parsed = createUserSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Formulaire invalide." };
  }

  const normalized = normalizeUserInput(parsed.data);
  if ("error" in normalized) return { error: normalized.error };

  if (currentUser.role === "ADMIN" && normalized.data.role !== "USER") return { error: "Vous pouvez uniquement créer des comptes USER." };

  const existing = await db.user.findUnique({ where: { email: normalized.data.email! }, select: { id: true } });
  if (existing) return { error: "Un compte utilise déjà cet identifiant. Ajoutez un prénom ou un nom pour le distinguer." };

  try {
    const passwordHash = await hashPassword(parsed.data.password);
    await quotaTransaction(async tx => {
      if (currentUser.role === "ADMIN") await transferQuota(tx, currentUser.id, normalized.data.quota ?? 0);
      await tx.user.create({ data: {
        ...normalized.data,
        passwordHash,
        parentId: currentUser.role === "ADMIN" ? currentUser.id : null,
      } });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "QUOTA_INSUFFICIENT") return { error: "Places disponibles insuffisantes pour cette attribution." };
    if (isUniqueViolation(error)) return { error: UNIQUE_ERROR };
    throw error;
  }

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  redirect("/admin/users");
}

/** Modification d'un utilisateur (SUPER_ADMIN ou ADMIN responsable). */
export async function updateUser(
  userId: string,
  _prevState: UserActionState,
  formData: FormData
): Promise<UserActionState> {
  const currentUser = await requireUserOrThrow(["SUPER_ADMIN", "ADMIN"]);

  const parsed = updateUserSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Formulaire invalide." };
  }

  const normalized = normalizeUserInput(parsed.data);
  if ("error" in normalized) return { error: normalized.error };
  const { data } = normalized;

  const passwordChanged = parsed.data.password !== "";
  const passwordHash = passwordChanged ? await hashPassword(parsed.data.password) : undefined;
  try {
    const result = await quotaTransaction(async tx => {
      const target = await tx.user.findUnique({ where: { id: userId } });
      if (!target) return { error: "Utilisateur introuvable." };
      if (currentUser.role === "ADMIN" && (target.parentId !== currentUser.id || target.role !== "USER" || data.role !== "USER")) {
        return { error: "Vous pouvez uniquement modifier vos propres utilisateurs USER." };
      }
      if (target.id === currentUser.id && data.role !== "SUPER_ADMIN") return { error: "Vous ne pouvez pas modifier votre propre rôle." };
      const children = await tx.user.count({ where: { parentId: target.id } });
      if ((target.parentId || children > 0) && data.role !== target.role) return { error: "Le rôle d’un compte rattaché à une délégation ne peut pas être modifié." };
      const used = await tx.ticket.aggregate({ where: { createdById: userId, status: { not: "CANCELLED" } }, _sum: { guestCount: true } });
      if ((data.role === "ADMIN" || data.role === "USER") && (data.quota ?? 0) < (used._sum.guestCount ?? 0)) return { error: "Le quota ne peut pas être inférieur aux places déjà utilisées." };
      if (target.parentId) await transferQuota(tx, target.parentId, (data.quota ?? 0) - (target.quota ?? 0));
      await tx.user.update({ where: { id: userId }, data: { ...data, ...(passwordHash ? { passwordHash } : {}) } });
      return { error: null };
    });
    if (result.error) return result;
  } catch (error) {
    if (error instanceof Error && error.message === "QUOTA_INSUFFICIENT") return { error: "Places disponibles insuffisantes pour cette attribution." };
    if (isUniqueViolation(error)) return { error: UNIQUE_ERROR };
    throw error;
  }

  // Sécurité : un changement de mot de passe invalide les sessions existantes.
  if (passwordChanged) await revokeUserSessions(userId);

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  redirect("/admin/users");
}

/** Activation / désactivation d'un utilisateur (SUPER_ADMIN ou ADMIN responsable). */
export async function setUserActive(
  userId: string,
  isActive: boolean,
  _prevState: UserActionState,
  _formData: FormData
): Promise<UserActionState> {
  const currentUser = await requireUserOrThrow(["SUPER_ADMIN", "ADMIN"]);

  if (userId === currentUser.id) {
    return { error: "Vous ne pouvez pas désactiver votre propre compte." };
  }

  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) return { error: "Utilisateur introuvable." };

  if (currentUser.role === "ADMIN" && (target.parentId !== currentUser.id || target.role !== "USER")) return { error: "Vous pouvez uniquement gérer vos propres utilisateurs USER." };

  await db.user.update({ where: { id: userId }, data: { isActive } });

  // Désactivation = accès coupé immédiatement (sessions révoquées).
  if (!isActive) await revokeUserSessions(userId);

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  return { error: null };
}
