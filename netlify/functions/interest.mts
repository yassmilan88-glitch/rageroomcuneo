import type { Config } from "@netlify/functions";
import { sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { dateViews } from "../../db/schema.js";
import { dateRejectionReason, nowInTimezone } from "../../lib/booking.js";

/**
 * Quante altre persone stanno guardando i giorni del calendario.
 *
 * POST { v, date }  → segna che il visitatore `v` ha aperto quel giorno.
 * GET  ?v=...       → per ogni giorno: persone che lo guardano adesso (ultimi
 *                     10 minuti) e nelle ultime 24 ore, escluso chi chiede.
 *
 * Sono numeri veri: niente valori inventati. `v` è un codice casuale del browser.
 */

const LIVE_MINUTES = 10;
const DAY_HOURS = 24;
const KEEP_DAYS = 3;
const MAX_DATES = 5;
const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|axios/i;

function validVisitor(v: unknown): v is string {
  return typeof v === "string" && /^[a-z0-9]{8,40}$/i.test(v);
}

async function record(req: Request): Promise<Response> {
  if (BOT_UA.test(req.headers.get("user-agent") || "")) return new Response(null, { status: 204 });
  let body: { v?: unknown; date?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  const { v, date } = body;
  if (!validVisitor(v) || typeof date !== "string" || dateRejectionReason(date)) {
    return Response.json({ ok: false }, { status: 400 });
  }

  // Una riga per visitatore e giorno ogni 10 minuti: basta per contare e tiene la tabella piccola.
  await db.execute(sql`
    INSERT INTO ${dateViews} (visitor, slot_date)
    SELECT ${v}, ${date}
    WHERE NOT EXISTS (
      SELECT 1 FROM ${dateViews}
      WHERE visitor = ${v} AND slot_date = ${date}
        AND viewed_at > now() - make_interval(mins => ${LIVE_MINUTES})
    )`);
  await db.execute(sql`DELETE FROM ${dateViews} WHERE viewed_at < now() - make_interval(days => ${KEEP_DAYS})`);
  return new Response(null, { status: 204 });
}

async function counts(req: Request): Promise<Response> {
  const v = new URL(req.url).searchParams.get("v");
  const me = validVisitor(v) ? v : "";
  const today = nowInTimezone().date;

  const result = await db.execute<{ slot_date: string; live: number; day: number }>(sql`
    SELECT slot_date,
           COUNT(DISTINCT visitor) FILTER (WHERE viewed_at > now() - make_interval(mins => ${LIVE_MINUTES}))::int AS live,
           COUNT(DISTINCT visitor)::int AS day
    FROM ${dateViews}
    WHERE viewed_at > now() - make_interval(hours => ${DAY_HOURS})
      AND visitor <> ${me}
      AND visitor NOT LIKE 'claudetest%' -- visite di prova, non contano
      AND slot_date >= ${today}
    GROUP BY slot_date
    ORDER BY live DESC, day DESC, slot_date ASC
    LIMIT ${MAX_DATES}`);

  const rows = (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows ?? []) as {
    slot_date: string;
    live: number;
    day: number;
  }[];

  return Response.json(
    { dates: rows.map((r) => ({ date: r.slot_date, live: Number(r.live), day: Number(r.day) })) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export default async (req: Request) => {
  try {
    return req.method === "POST" ? await record(req) : await counts(req);
  } catch (error) {
    console.error("Errore interesse giorni", error);
    return Response.json({ dates: [] }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
};

export const config: Config = {
  path: "/api/interesse",
  method: ["GET", "POST"],
};
