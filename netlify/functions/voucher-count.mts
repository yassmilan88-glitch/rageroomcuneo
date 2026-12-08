import type { Config } from "@netlify/functions";
import { isPaymentEnabled } from "../../lib/payments.js";
import { countSoldVouchers } from "../../lib/vouchers.js";

/**
 * Quanti buoni regalo sono stati venduti, per il contatore sul sito.
 *
 * È un numero vero letto da Stripe, mai inventato o arrotondato in su. Sotto
 * la soglia il numero non esce nemmeno dal server: un "3 venduti" farebbe
 * l'effetto contrario. La risposta resta in cache 10 minuti, così Stripe non
 * viene interrogato a ogni visita.
 */

/** Da quanti buoni venduti in su il contatore compare sul sito. */
const MIN_TO_SHOW = 20;

/**
 * Buoni venduti fuori dal sito (link di pagamento, in contanti), che Stripe
 * non riconosce come buoni del sito. Da aggiornare a mano, solo con numeri veri.
 */
const SOLD_OUTSIDE_SITE = 0;

const HEADERS = {
  "Cache-Control": "public, max-age=0, must-revalidate",
  "Netlify-CDN-Cache-Control": "public, durable, s-maxage=600, stale-while-revalidate=3600",
};

export default async () => {
  if (!isPaymentEnabled()) return Response.json({ show: false }, { headers: HEADERS });
  try {
    const onSite = await countSoldVouchers();
    const count = onSite + SOLD_OUTSIDE_SITE;
    // Solo nei log di Netlify, per controllo: il numero esatto anche sotto la soglia.
    console.log(`Buoni venduti: ${onSite} sul sito + ${SOLD_OUTSIDE_SITE} fuori dal sito = ${count}`);
    if (count < MIN_TO_SHOW) return Response.json({ show: false }, { headers: HEADERS });
    return Response.json({ show: true, count }, { headers: HEADERS });
  } catch (error) {
    console.error("Errore conteggio buoni regalo", error);
    return Response.json({ show: false }, { headers: { "Cache-Control": "no-store" } });
  }
};

export const config: Config = {
  path: "/api/buoni-venduti",
  method: "GET",
};
