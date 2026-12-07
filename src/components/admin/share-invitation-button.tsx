"use client";

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { InvitationCard } from "@/components/invitation/invitation-card";

export function ShareInvitationButton({ url, guestName, guestCount, reference }: {
  url: string; guestName: string; guestCount: number; reference: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<string>();
  const [file, setFile] = useState<File>();
  const [canShare, setCanShare] = useState(false);

  async function prepare() {
    setMessage("");
    setFile(undefined);
    setBusy(true);
    dialog.current?.showModal();
    try {
      const [{ default: html2canvas }, { default: QRCode }] = await Promise.all([import("html2canvas"), import("qrcode")]);
      const qrDataUrl = await QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 4, width: 480, color: { dark: "#43563E", light: "#FFFDF8" } });
      flushSync(() => setQr(qrDataUrl));
      await document.fonts.ready;
      const element = card.current!;
      await Promise.all(Array.from(element.querySelectorAll("img")).map(img => { img.loading = "eager"; return img.decode(); }));
      const canvas = await html2canvas(element, { scale: 2, backgroundColor: "#faf7f1", useCORS: true });
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("PNG generation failed")), "image/png"));
      const name = guestName.normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "invite";
      const png = new File([blob], `billet-${name}-${reference}.png`, { type: "image/png" });
      setFile(png);
      setCanShare(typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [png] }));
    } catch {
      setMessage("Impossible de préparer l’image. Fermez cette fenêtre et réessayez.");
    } finally {
      setBusy(false);
      setQr(undefined);
    }
  }

  function download() {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    setMessage("Image téléchargée. Vous pouvez la joindre dans WhatsApp ou une autre application.");
  }

  async function share() {
    if (!file) return;
    try {
      // A separate click after rendering preserves the browser's required user activation.
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage("Le partage n’a pas abouti. Vous pouvez télécharger l’image ci-dessous.");
    }
  }

  return <>
    <button type="button" disabled={busy} onClick={prepare} className="text-xs uppercase tracking-[0.15em] text-gold-dark underline-offset-4 hover:underline disabled:opacity-50">{busy ? "Préparation…" : "Partager"}</button>
    {qr && <div aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0, width: 720, pointerEvents: "none" }}>
      <div ref={card}><InvitationCard guestName={guestName} guestCount={guestCount} reference={reference} qrDataUrl={qr} /></div>
    </div>}
    <dialog ref={dialog} aria-labelledby={titleId} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-gold/30 bg-ivory p-6 text-left text-cocoa shadow-xl backdrop:bg-black/50">
      <div className="flex items-start justify-between gap-4">
        <h2 id={titleId} className="font-serif text-2xl">Partager le billet</h2>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Fermer" className="px-2 text-2xl">×</button>
      </div>
      <p className="mt-2 break-words text-sm text-cocoa-light">{guestName}</p>
      <div role="status" className="my-4 text-sm text-cocoa-light">{busy ? "Préparation de l’image avec le nom et le QR code…" : file ? canShare ? "Votre billet est prêt à être envoyé en image." : "Téléchargez le billet pour le joindre dans WhatsApp ou une autre application." : ""}</div>
      {file && <div className="grid gap-3">
        {canShare && <button type="button" onClick={share} className="rounded-lg bg-cocoa px-4 py-3 text-sm text-ivory">Partager l’image</button>}
        <button type="button" onClick={download} className="rounded-lg border border-cocoa/20 px-4 py-3 text-sm">Télécharger l’image</button>
      </div>}
      <p role="status" className="mt-3 text-sm text-sage-dark">{message}</p>
    </dialog>
  </>;
}
