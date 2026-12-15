"use client";

import { useRef, useState } from "react";
import { groupGuests, guestListPdf, statuses, summary, type GuestRow } from "./guest-list";

const types = { "1": "Simple", "2": "Couple", other: "Groupe (3 ou plus)" };
const field = "mt-1 block w-full rounded-lg border border-cocoa/20 bg-white p-3 text-base";

export function ExportGuestList({ rows, query }: { rows: GuestRow[]; query: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState("valid");
  const [type, setType] = useState("");
  const [creator, setCreator] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const creators = new Map(rows.map(row => [row.creatorId, row.creator]));
  const groups = groupGuests(rows);
  const filtered = groups.filter(group => !selected.length || selected.includes(group.label))
    .flatMap(group => group.guests).filter(row =>
      (status === "valid" ? row.status !== "CANCELLED" : !status || row.status === status) &&
      (!type || (type === "other" ? row.guestCount > 2 : row.guestCount === Number(type))) &&
      (!creator || row.creatorId === creator)
    );
  const statusOptions = { valid: "Actifs et scannés", "": "Tous les statuts", ...statuses };
  async function download() {
    setBusy(true);
    setError(false);
    try {
      const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
        import("pdfmake/build/pdfmake"), import("pdfmake/build/vfs_fonts"),
      ]);
      const filters = [
        statusOptions[status as keyof typeof statusOptions], types[type as keyof typeof types] || "Tous les types",
        creator && creators.get(creator), query && `Recherche « ${query} »`,
      ].filter(Boolean).join("   /   ");
      const pdf = pdfMake.createPdf(guestListPdf(filtered, filters), undefined, undefined, fonts);
      await new Promise<void>(resolve => pdf.download("liste-invites-ange-cedric.pdf", resolve));
      dialog.current?.close();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" onClick={() => dialog.current?.showModal()} className="rounded-full border border-cocoa/30 px-5 py-3 text-sm text-cocoa hover:border-gold">Exporter en PDF</button>
    <dialog ref={dialog} aria-labelledby="export-heading" className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,34rem)] overflow-auto rounded-2xl bg-ivory p-6 text-cocoa shadow-xl backdrop:bg-black/50">
      <div className="flex items-center justify-between">
        <h2 id="export-heading" className="font-serif text-3xl">Exporter la liste</h2>
        <button type="button" aria-label="Fermer" onClick={() => dialog.current?.close()} className="px-2 text-2xl">×</button>
      </div>
      {query && <p className="mt-2 text-sm">Recherche en cours « {query} »</p>}
      <fieldset disabled={busy} className="mt-5 space-y-4 text-sm">
        <legend className="mb-2 font-semibold">Lien avec l’invité</legend>
        <p>Le PDF regroupe les invités par lien. Sélectionnez un ou plusieurs groupes, ou laissez tout décoché pour les inclure tous.</p>
        <div className="grid max-h-44 gap-2 overflow-auto rounded-lg border border-cocoa/15 bg-white p-3 sm:grid-cols-2">
          {groups.map(({ label, guests }) => (
            <label key={label} className="flex items-center gap-2 break-all py-1">
              <input type="checkbox" className="size-4 shrink-0 accent-sage-dark" checked={selected.includes(label)}
                onChange={e => setSelected(e.target.checked ? [...selected, label] : selected.filter(item => item !== label))} />
              {label} ({guests.length})
            </label>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>Statut<select className={field} value={status} onChange={e => setStatus(e.target.value)}>
            {Object.entries(statusOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Type de billet<select className={field} value={type} onChange={e => setType(e.target.value)}>
            <option value="">Tous les types</option>
            {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </div>
        {creators.size > 1 && <label className="block">Créé par<select className={field} value={creator} onChange={e => setCreator(e.target.value)}>
          <option value="">Tous les créateurs</option>
          {[...creators].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>}
        <p aria-live="polite" className="font-semibold">{filtered.length ? summary(filtered) : "Aucun billet pour ces filtres."}</p>
        {error && <p role="alert">Impossible de générer le PDF. Veuillez réessayer.</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" className="underline" onClick={() => { setSelected([]); setStatus("valid"); setType(""); setCreator(""); }}>Réinitialiser</button>
          <button type="button" className="admin-primary disabled:opacity-50" disabled={!filtered.length || busy} onClick={download}>{busy ? "Préparation…" : "Télécharger le PDF"}</button>
        </div>
      </fieldset>
    </dialog>
  </>;
}
