"use client";

import { useActionState } from "react";
import type { TicketActionState } from "@/features/tickets/actions";

const initialState: TicketActionState = { error: null };

/**
 * Bouton supprimer/réactiver un billet.
 */
export function TicketStatusForm({
  action,
  actionType,
  guestName,
}: {
  action: (state: TicketActionState, formData: FormData) => Promise<TicketActionState>;
  actionType: "delete" | "reactivate";
  guestName: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);

  const isDelete = actionType === "delete";

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (
          isDelete &&
          !window.confirm(`Supprimer définitivement le billet de ${guestName} ? Le lien et le QR code ne seront plus valides. Les places seront libérées.`)
        ) {
          e.preventDefault();
        }
      }}
      className="inline"
    >
      <button
        type="submit"
        disabled={pending}
        className={
          isDelete
            ? "text-xs uppercase tracking-[0.15em] text-red-800 underline-offset-4 hover:underline disabled:opacity-50"
            : "text-xs uppercase tracking-[0.15em] text-sage-dark underline-offset-4 hover:underline disabled:opacity-50"
        }
      >
        {pending ? "…" : isDelete ? "Supprimer" : "Réactiver"}
      </button>
      {state.error && (
        <span className="ml-2 text-xs text-red-800">{state.error}</span>
      )}
    </form>
  );
}
