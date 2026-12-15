import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth/guards";
import { db } from "@/server/db";
import { getQuotaUsedBy } from "@/server/queries/stats";
import { deleteTicket, reactivateTicket } from "@/features/tickets/actions";
import { TicketStatusForm } from "@/features/tickets/ticket-status-form";
import { ShareInvitationButton } from "@/components/admin/share-invitation-button";
import { ExportGuestList } from "@/features/tickets/export-guest-list";
import { wedding } from "@/config/wedding";

export const metadata: Metadata = {
  title: "Mes billets",
};

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: "Actif", className: "text-sage-dark" },
  CHECKED_IN: { label: "Scanné", className: "text-gold-dark" },
  CANCELLED: { label: "Annulé", className: "text-red-700" },
};

export default async function TicketsPage({ searchParams }: PageProps<"/admin/tickets">) {
  const user = await requireUser(["SUPER_ADMIN", "ADMIN", "USER"]);
  const { sort: requestedSort, q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 120) : "";
  const sort = requestedSort === "az" || requestedSort === "created_at_asc"
    ? requestedSort
    : "created_at_desc";

  // SUPER_ADMIN voit tous les billets, ADMIN voit uniquement les siens
  const isSuperAdmin = user.role === "SUPER_ADMIN";

  const [tickets, quotaUsed] = await Promise.all([
    db.ticket.findMany({
      where: {
        ...(isSuperAdmin ? {} : { createdById: user.id }),
        guestName: query ? { contains: query.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } : undefined,
      },
      orderBy: [{ createdAt: sort === "created_at_asc" ? "asc" : "desc" }, { id: "asc" }],
      include: {
        createdBy: { select: { fullName: true } },
        checkIn: { select: { checkedInAt: true } },
      },
    }),
    user.quota !== null ? getQuotaUsedBy(user.id) : Promise.resolve(0),
  ]);

  if (sort === "az") {
    tickets.sort((a, b) => a.guestName.localeCompare(b.guestName, "fr", { sensitivity: "base", numeric: true }) || a.id.localeCompare(b.id));
  }

  const quotaRemaining = user.quota !== null ? user.quota - quotaUsed : null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-light text-cocoa">
            {isSuperAdmin ? "Tous les billets" : "Mes billets"}
          </h1>
          {quotaRemaining !== null && (
            <p className="mt-1 text-sm font-light text-cocoa-light">
              {quotaUsed} / {user.quota} personnes invitées
              {quotaRemaining > 0 && ` · ${quotaRemaining} places restantes`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {user.role !== "USER" && tickets.length > 0 && (
            <ExportGuestList key={query} query={query} rows={tickets.map(ticket => ({
              guestName: ticket.guestName,
              relationship: ticket.relationship,
              guestCount: ticket.guestCount,
              reference: ticket.reference,
              status: ticket.status,
              creator: ticket.createdBy.fullName,
              creatorId: ticket.createdById,
            }))} />
          )}
        <Link
          href="/admin/tickets/new"
          className="bg-cocoa px-6 py-3 text-xs uppercase tracking-[0.25em] text-ivory transition-colors hover:bg-night"
        >
          Nouveau billet
        </Link>
        </div>
      </div>

      <form role="search" action="/admin/tickets" method="get" className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="sort" value={sort} />
        <input
          key={query}
          type="search"
          name="q"
          aria-label="Nom de l’invité ou du couple"
          placeholder="Nom de l’invité ou du couple"
          defaultValue={query}
          maxLength={120}
          className="min-w-0 flex-auto rounded-lg border border-cocoa/20 bg-white px-4 py-3 text-base text-cocoa focus:border-gold sm:max-w-md"
        />
        <button type="submit" className="admin-primary">Rechercher</button>
        {query && (
          <Link href={{ pathname: "/admin/tickets", query: { sort } }} className="text-sm text-cocoa underline underline-offset-4">
            Effacer la recherche
          </Link>
        )}
      </form>

      <nav aria-label="Trier les billets" className="flex flex-wrap items-center gap-2">
        <span className="mr-2 text-sm text-cocoa-light">Trier par :</span>
        {[
          { value: "az", label: "Nom A–Z" },
          { value: "created_at_desc", label: "Plus récents" },
          { value: "created_at_asc", label: "Plus anciens" },
        ].map(option => (
          <Link
            key={option.value}
            href={{ pathname: "/admin/tickets", query: { sort: option.value, ...(query && { q: query }) } }}
            aria-current={sort === option.value ? "page" : undefined}
            className={`rounded-full border px-4 py-2 text-sm transition-colors ${sort === option.value ? "border-cocoa bg-cocoa text-ivory" : "border-cocoa/20 bg-white text-cocoa hover:border-gold"}`}
          >
            {option.label}
          </Link>
        ))}
      </nav>

      {tickets.length === 0 ? (
        <p className="text-sm font-light text-cocoa-light">
          {query ? <>Aucun billet trouvé pour « {query} ».</> : "Aucun billet pour le moment."}
        </p>
      ) : (
        <div className="overflow-x-auto border border-cocoa/10 bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-cocoa/10 text-[11px] uppercase tracking-[0.18em] text-cocoa-light">
                <th className="px-5 py-4 font-medium">Invité</th>
                <th className="px-5 py-4 font-medium">Lien avec l’invité</th>
                <th className="px-5 py-4 font-medium">Personnes</th>
                {isSuperAdmin && (
                  <th className="px-5 py-4 font-medium">Créé par</th>
                )}
                <th className="px-5 py-4 font-medium">Statut</th>
                <th className="px-5 py-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((ticket) => {
                const status = STATUS_LABELS[ticket.status];
                const canModify = user.role !== "USER" &&
                  ticket.status !== "CHECKED_IN" &&
                  (isSuperAdmin || ticket.createdById === user.id);

                return (
                  <tr
                    key={ticket.id}
                    className="border-b border-cocoa/5 last:border-0"
                  >
                    <td className="px-5 py-4 text-cocoa">{ticket.guestName}</td>
                    <td className="px-5 py-4 text-cocoa-light [overflow-wrap:anywhere]">
                      {ticket.relationship?.trim() || "Non renseigné"}
                    </td>
                    <td className="px-5 py-4 tabular-nums text-cocoa-light">
                      {ticket.guestCount}
                    </td>
                    {isSuperAdmin && (
                      <td className="px-5 py-4 text-cocoa-light">
                        {ticket.createdBy.fullName}
                      </td>
                    )}
                    <td className="px-5 py-4">
                      <span className={status.className}>{status.label}</span>
                      {ticket.checkIn && (
                        <span className="ml-2 text-[10px] text-cocoa/50">
                          {new Date(ticket.checkIn.checkedInAt).toLocaleString(
                            "fr-FR",
                            { dateStyle: "short", timeStyle: "short" }
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-4">
                        <Link
                          href={`/admin/tickets/${ticket.id}/invitation`}
                          className="text-xs uppercase tracking-[0.15em] text-cocoa-light underline-offset-4 hover:underline hover:text-cocoa"
                        >
                          Invitation
                        </Link>
                        {ticket.status !== "CANCELLED" && (
                          <ShareInvitationButton
                            guestCount={ticket.guestCount}
                            reference={ticket.reference}
                            guestName={ticket.guestName}
                            url={`${wedding.meta.siteUrl.replace(/\/$/, "")}/invitation/${ticket.token}`}
                          />
                        )}
                        {canModify && ticket.status === "ACTIVE" && (
                          <>
                            <Link
                              href={`/admin/tickets/${ticket.id}`}
                              className="text-xs uppercase tracking-[0.15em] text-gold-dark underline-offset-4 hover:underline"
                            >
                              Modifier
                            </Link>
                          </>
                        )}
                        {canModify && !ticket.checkIn && (
                          <TicketStatusForm
                            action={deleteTicket.bind(null, ticket.id)}
                            actionType="delete"
                            guestName={ticket.guestName}
                          />
                        )}
                        {canModify && ticket.status === "CANCELLED" && (
                          <TicketStatusForm
                            action={reactivateTicket.bind(null, ticket.id)}
                            actionType="reactivate"
                            guestName={ticket.guestName}
                          />
                        )}
                        {ticket.status === "CHECKED_IN" && (
                          <span className="text-xs text-cocoa/40">
                            Scanné
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs font-light text-cocoa-light">
        {user.role === "USER" ? "Vous pouvez créer et télécharger vos billets. Pour toute correction, contactez le super administrateur." : "Les billets scannés ne peuvent plus être modifiés. La suppression est définitive et libère les places correspondantes."}
      </p>
    </div>
  );
}
