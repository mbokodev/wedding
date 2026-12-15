import { z } from "zod";

/**
 * Validation des formulaires de gestion des billets (ADMIN / SUPER_ADMIN).
 */

export const ticketSchema = z.object({
  guestName: z
    .string()
    .trim()
    .min(2, "Le nom doit contenir au moins 2 caractères")
    .max(120, "Nom trop long"),
  relationship: z.string().trim().max(100, "Le lien avec l’invité est limité à 100 caractères.").transform(value => value || null).optional(),
  guestCount: z.coerce
    .number({ message: "Nombre invalide" })
    .int("Le nombre doit être un entier")
    .min(1, "Au moins 1 personne requise")
    .max(50, "Maximum 50 personnes par billet"),
});

export type TicketFormValues = z.infer<typeof ticketSchema>;

/** À la création, le nombre de places est calculé exclusivement côté serveur. */
export const createTicketSchema = z.object({
  guestName: ticketSchema.shape.guestName,
  relationship: ticketSchema.shape.relationship,
  ticketType: z.enum(["simple", "couple"], { message: "Choisissez un billet simple ou couple." }),
}).transform(({ ticketType, ...guest }) => ({ ...guest, guestCount: ticketType === "couple" ? 2 : 1 }));
