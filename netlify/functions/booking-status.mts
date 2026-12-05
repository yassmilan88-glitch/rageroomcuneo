import type { Config } from "@netlify/functions";
import { timingSafeEqual } from "node:crypto";
import { findById, pingDatabase, publicViewWithPromo } from "../../lib/bookings-store.js";
import { finalizePaidBooking } from "../../lib/finalize.js";
import { getStripe, isPaymentEnabled } from "../../lib/payments.js";

function tokenMatches(expected: string, provided: string): boolean {
  if (!expected || expected.length !== provided.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

/**
 * Stato di una prenotazione, letto dalla pagina di ritorno dal pagamento.
 * Serve il token generato alla creazione, così nessuno può sfogliare le
 * prenotazioni altrui cambiando l'id nell'URL.
 *
 * Se il webhook di Stripe non è ancora arrivato, l'esito del pagamento viene
 * chiesto direttamente a Stripe: il cliente vede subito la conferma giusta.
 */
export default async (req: Request) => {
  const params = new URL(req.url).searchParams;

  // Riscaldamento chiesto dal sito un attimo prima di aprire Stripe: al ritorno
  // dal pagamento la conferma compare subito invece di dopo qualche secondo.
  if (params.get("warm") === "1") {
    try {
      await pingDatabase();
    } catch (error) {
      console.error("Riscaldamento database non riuscito", error);
    }
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  const id = Number(params.get("id"));
  const token = params.get("token") || "";

  if (!Number.isInteger(id) || id <= 0 || !token) {
    return Response.json({ ok: false, error: "Prenotazione non trovata." }, { status: 400 });
  }

  let booking;
  try {
    booking = await findById(id);
  } catch (error) {
    console.error("Errore lettura prenotazione", error);
    return Response.json({ ok: false, error: "Servizio non disponibile." }, { status: 503 });
  }

  if (!booking || !tokenMatches(booking.publicToken, token)) {
    return Response.json({ ok: false, error: "Prenotazione non trovata." }, { status: 404 });
  }

  if (booking.status === "pending" && booking.stripeSessionId && isPaymentEnabled()) {
    try {
      const session = await getStripe().checkout.sessions.retrieve(booking.stripeSessionId);
      if (session.payment_status === "paid") {
        booking = await finalizePaidBooking(booking, session);
      }
    } catch (error) {
      console.error("Errore verifica pagamento su Stripe", error);
    }
  }

  return Response.json(
    { ok: true, booking: await publicViewWithPromo(booking) },
    { headers: { "Cache-Control": "no-store" } },
  );
};

export const config: Config = {
  path: "/api/prenotazione",
  method: "GET",
};
