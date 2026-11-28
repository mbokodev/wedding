import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth/guards";
import { db } from "@/server/db";
import {
  getGlobalStats,
  getQuotaUsageByUser,
  getQuotaUsedBy,
} from "@/server/queries/stats";

export const metadata: Metadata = {
  title: "Tableau de bord",
};

export default async function AdminPage() {
  const user = await requireUser(["SUPER_ADMIN", "ADMIN"]);

  return user.role === "SUPER_ADMIN" ? (
    <SuperAdminDashboard />
  ) : (
    <AdminDashboard userId={user.id} quota={user.quota} />
  );
}

// ------------------------------------------------------------
// SUPER_ADMIN : vue globale
// ------------------------------------------------------------

async function SuperAdminDashboard() {
  const [stats, usage, admins] = await Promise.all([
    getGlobalStats(),
    getQuotaUsageByUser(),
    db.user.findMany({
      where: { role: "ADMIN" },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, quota: true, isActive: true },
    }),
  ]);

  const cards = [
    { label: "Capacité totale", value: stats.totalGuestCapacity, unit: "places" },
    { label: "Personnes invitées", value: stats.invitedGuests, unit: "personnes" },
    {
      label: "Places restantes",
      value: stats.remainingCapacity,
      unit: "places",
      alert: stats.remainingCapacity < 0,
    },
    { label: "Billets émis", value: stats.ticketsTotal, unit: "billets" },
    { label: "Billets scannés", value: stats.ticketsScanned, unit: "billets" },
    { label: "Personnes entrées", value: stats.guestsEntered, unit: "personnes" },
    { label: "Admins actifs", value: stats.activeAdmins, unit: "comptes" },
    { label: "Agents check-in", value: stats.activeAgents, unit: "comptes" },
  ];

  return (
    <div className="space-y-12">
      <section>
        <div className="admin-welcome">
          <div><p className="admin-eyebrow">Chaque détail compte</p>
          <h1>Préparons <em>notre grand jour.</em></h1>
          <p>Vos invitations, vos proches et les préparatifs, réunis au même endroit.</p></div>
          <Link href="/admin/tickets/new" className="admin-primary">+ Créer un billet</Link>
        </div>
        <h2 className="admin-section-title">En un regard</h2>
        <dl className="admin-stats">
          {cards.map((card) => (
            <div
              key={card.label}
              className="admin-stat-card"
            >
              <dt className="text-[11px] uppercase tracking-[0.18em] text-cocoa-light">
                {card.label}
              </dt>
              <dd
                className={`mt-2 font-serif text-3xl font-light ${
                  card.alert ? "text-red-700" : "text-cocoa"
                }`}
              >
                {card.value}
                <span className="ml-2 text-xs font-sans uppercase tracking-wide text-cocoa/40">
                  {card.unit}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="admin-quota-panel">
        <div className="admin-panel-heading">
          <h2 className="font-serif text-2xl font-light text-cocoa">
            Répartition des quotas
          </h2>
          <Link
            href="/admin/users"
            className="text-xs uppercase tracking-[0.2em] text-gold-dark underline-offset-4 hover:underline"
          >
            Gérer les utilisateurs
          </Link>
        </div>

        {admins.length === 0 ? (
          <p className="mt-4 text-sm font-light text-cocoa-light">
            Aucun admin pour le moment.
          </p>
        ) : (
          <ul className="mt-5 space-y-4">
            {admins.map((admin) => {
              const used = usage.get(admin.id) ?? 0;
              const quota = admin.quota ?? 0;
              const percent =
                quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
              const over = quota > 0 && used > quota;

              return (
                <li key={admin.id} className="admin-quota-card">
                  <div className="flex items-baseline justify-between gap-4">
                    <p className="text-sm text-cocoa">
                      {admin.fullName}
                      {!admin.isActive && (
                        <span className="ml-2 text-[11px] uppercase tracking-wide text-red-700">
                          désactivé
                        </span>
                      )}
                    </p>
                    <p
                      className={`text-sm tabular-nums ${
                        over ? "text-red-700" : "text-cocoa-light"
                      }`}
                    >
                      {used} / {quota} personnes
                    </p>
                  </div>
                  <div className="mt-3 h-1.5 w-full bg-ivory-dark">
                    <div
                      className={over ? "h-full bg-red-600" : "h-full bg-gold"}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

// ------------------------------------------------------------
// ADMIN : aperçu personnel (le dashboard complet arrive en phase 6)
// ------------------------------------------------------------

async function AdminDashboard({
  userId,
  quota,
}: {
  userId: string;
  quota: number | null;
}) {
  const [used, delegates, usage] = await Promise.all([
    getQuotaUsedBy(userId),
    db.user.findMany({
      where: { parentId: userId, role: "USER" },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, quota: true, isActive: true },
    }),
    getQuotaUsageByUser(),
  ]);
  const total = quota ?? 0;
  const remaining = total - used;

  return (
    <div className="space-y-8">
      <div className="admin-welcome"><div><p className="admin-eyebrow">Nos proches, à nos côtés</p><h1>Mes <em>invitations.</em></h1><p>Préparez les billets de ceux qui partageront cette journée.</p></div><Link href="/admin/tickets/new" className="admin-primary">+ Créer un billet</Link></div>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="border border-cocoa/10 bg-white px-5 py-4">
          <dt className="text-[11px] uppercase tracking-[0.18em] text-cocoa-light">
            Mon quota
          </dt>
          <dd className="mt-2 font-serif text-3xl font-light text-cocoa">
            {total}
          </dd>
        </div>
        <div className="border border-cocoa/10 bg-white px-5 py-4">
          <dt className="text-[11px] uppercase tracking-[0.18em] text-cocoa-light">
            Personnes invitées
          </dt>
          <dd className="mt-2 font-serif text-3xl font-light text-cocoa">{used}</dd>
        </div>
        <div className="border border-cocoa/10 bg-white px-5 py-4">
          <dt className="text-[11px] uppercase tracking-[0.18em] text-cocoa-light">
            Places restantes
          </dt>
          <dd
            className={`mt-2 font-serif text-3xl font-light ${
              remaining < 0 ? "text-red-700" : "text-cocoa"
            }`}
          >
            {remaining}
          </dd>
        </div>
      </dl>
      <p className="text-sm font-light text-cocoa-light">
        Retrouvez vos invitations, téléchargez les billets et partagez-les avec vos proches.
        {" "}<Link href="/admin/tickets" className="underline underline-offset-4">Gérer mes billets →</Link>
      </p>
      <section className="admin-quota-panel" aria-labelledby="delegated-users-title">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="delegated-users-title" className="font-serif text-2xl text-cocoa">Mes utilisateurs</h2>
          <Link href="/admin/users/new" className="admin-primary">+ Ajouter un utilisateur</Link>
        </div>
        <p className="mt-3 text-sm text-cocoa-light">
          {delegates.reduce((sum, delegate) => sum + (delegate.quota ?? 0), 0)} places attribuées à vos utilisateurs, déjà déduites de votre quota personnel. Un billet couple compte pour 2 places.
        </p>
        {delegates.length === 0 ? (
          <p className="mt-5 text-sm text-cocoa-light">Vous n’avez pas encore attribué de places à un utilisateur.</p>
        ) : (
          <ul className="mt-5 grid gap-4 sm:grid-cols-2">
            {delegates.map(delegate => {
              const allocated = delegate.quota ?? 0;
              const consumed = usage.get(delegate.id) ?? 0;
              return (
                <li key={delegate.id} className="admin-quota-card">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-serif text-xl text-cocoa">{delegate.fullName}</h3>
                    <span className={delegate.isActive ? "text-sm text-sage-dark" : "text-sm text-red-700"}>{delegate.isActive ? "Actif" : "Désactivé"}</span>
                  </div>
                  <dl className="my-4 grid grid-cols-3 gap-3 text-sm text-cocoa-light">
                    <div><dt>Attribuées</dt><dd className="mt-1 text-xl text-cocoa">{allocated}</dd></div>
                    <div><dt>Utilisées</dt><dd className="mt-1 text-xl text-cocoa">{consumed}</dd></div>
                    <div><dt>Restantes</dt><dd className="mt-1 text-xl text-cocoa">{allocated - consumed}</dd></div>
                  </dl>
                  <Link href={`/admin/users/${delegate.id}`} className="text-sm text-gold-dark underline underline-offset-4">Gérer l’utilisateur et son quota →</Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
