import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";

export type GuestRow = {
  guestName: string;
  relationship: string | null;
  reference: string;
  guestCount: number;
  status: "ACTIVE" | "CHECKED_IN" | "CANCELLED";
  creator: string;
  creatorId: string;
};

export const statuses = { ACTIVE: "Actif", CHECKED_IN: "Scanné", CANCELLED: "Annulé" };
const labels = new Map([
  ["ami", "Amis"], ["amis", "Amis"], ["amie", "Amis"], ["amies", "Amis"],
  ["frere", "Frères"], ["freres", "Frères"], ["soeur", "Sœurs"], ["soeurs", "Sœurs"],
  ["collegue", "Collègues"], ["collegues", "Collègues"],
]);

export function groupGuests(rows: GuestRow[]) {
  const groups = new Map<string, { label: string; guests: GuestRow[] }>();
  for (const row of rows) {
    const name = row.relationship?.trim().replace(/\s+/g, " ") || "";
    const key = name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("œ", "oe");
    const label = labels.get(key) ?? (name || "Non renseigné");
    const id = labels.get(key) ?? key;
    const group = groups.get(id) ?? { label, guests: [] as GuestRow[] };
    group.guests.push(row);
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

export function summary(rows: GuestRow[]) {
  const count = rows.reduce((sum, row) => sum + (row.status === "CANCELLED" ? 0 : row.guestCount), 0);
  return `${rows.length} billet${rows.length > 1 ? "s" : ""}  ·  ${count} place${count > 1 ? "s" : ""}`;
}

export function guestListPdf(rows: GuestRow[], filters: string): TDocumentDefinitions {
  const green = "#324b39";
  const groups = groupGuests(rows);
  const tables = groups.map(({ label, guests }): Content => ({
    margin: [0, 14, 0, 0],
    table: {
      headerRows: 2, keepWithHeaderRows: 1, dontBreakRows: true,
      widths: [72, "*", 35, 108, 50],
      body: [
        [{ colSpan: 5, fillColor: green, color: "white", bold: true,
          columns: [{ text: label, fontSize: 12, width: "*" }, { text: summary(guests), alignment: "right", width: 142, margin: [0, 2, 0, 0] }] }, {}, {}, {}, {}],
        ["Référence", "Invité / couple", "Places", "Créé par", "Statut"].map(text => ({
          text, bold: true, color: green, fillColor: "#e7ede5", fontSize: 9,
        })),
        ...guests.map((row, index) => [
          row.reference, row.guestName, String(row.guestCount), row.creator, statuses[row.status],
        ].map(text => ({ text, fillColor: index % 2 ? "#f6f7f4" : "#ffffff" }))),
      ],
    },
    layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingTop: () => 6, paddingBottom: () => 6, paddingLeft: () => 7, paddingRight: () => 7 },
  }));
  return {
    pageSize: "A4", pageMargins: [34, 55, 34, 48],
    defaultStyle: { fontSize: 10, color: "#26392f" },
    info: { title: "Ange & Cédric – Liste des invités" },
    header: { margin: [34, 24, 34, 0], columns: [
      { text: "ANGE & CÉDRIC", characterSpacing: 2, bold: true, color: green },
      { text: "26 DÉCEMBRE 2026   /   DOUALA", alignment: "right", color: "#88632e", fontSize: 9 },
    ] },
    footer: (page, total) => ({ margin: [34, 15, 34, 0], fontSize: 9, color: green,
      columns: [{ text: "Liste des invités  ·  Usage interne" }, { text: `${page} / ${total}`, alignment: "right" }] }),
    content: [
      { text: "Liste des invités", fontSize: 24, bold: true, color: green },
      { text: summary(rows), fontSize: 13, color: "#88632e", margin: [0, 4, 0, 7] },
      { text: filters },
      ...(rows.some(row => row.status === "CANCELLED") ? [{ text: "Les billets annulés sont exclus du total des places." }] : []),
      ...tables,
    ],
  };
}
