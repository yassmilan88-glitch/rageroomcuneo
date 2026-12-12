/**
 * Regole di prenotazione di Rage Room Cuneo.
 * Unica fonte di verità per giorni di apertura, orari, stanze, acconto e
 * validazioni: usata sia dall'API disponibilità che dall'API di prenotazione.
 */

/**
 * Le sessioni durano 15 minuti (Light 10 minuti). Nessun margine prima o dopo:
 * la stanza è occupata solo per la durata della sessione, quindi le prenotazioni
 * possono stare una dopo l'altra (es. 20:00 e 20:15). Regola dei 10 min prima e
 * 20 min dopo tolta il 12 dic 2026.
 */
export const SESSION_MINUTES = 15;
/** Minuti in cui la stanza resta impegnata prima e dopo ogni sessione: nessuno. */
export const BUFFER_BEFORE_MINUTES = 0;
export const BUFFER_AFTER_MINUTES = 0;
export const TURNAROUND_MINUTES = BUFFER_BEFORE_MINUTES + BUFFER_AFTER_MINUTES;
/**
 * Gli orari di inizio si propongono ogni 15 minuti. Una prenotazione toglie
 * solo gli orari che si sovrappongono alla sessione (minuti extra compresi).
 */
export const SLOT_STEP_MINUTES = 15;

/** Apertura alle 14:00 in tutti i giorni lavorativi. */
export const OPENING_MINUTES = 14 * 60;
/** Chiusura alle 22:00 da mercoledì a venerdì. */
export const CLOSING_MINUTES = 22 * 60;
/** Chiusura a mezzanotte il sabato e la domenica. */
export const LATE_CLOSING_MINUTES = 24 * 60;

/**
 * Giorni di apertura, con la numerazione di `Date.getUTCDay()`
 * (0 = domenica … 6 = sabato): siamo aperti da mercoledì a domenica.
 */
export const OPEN_WEEKDAYS = [3, 4, 5, 6, 0];
/** Giorni con chiusura posticipata a mezzanotte: sabato e domenica. */
export const LATE_WEEKDAYS = [6, 0];

/** Apertura: sabato 19 dicembre 2026. Prima di questa data non si prenota. */
export const BOOKING_OPEN_DATE = "2026-12-19";

/**
 * Interruttore generale del sistema di prenotazione online.
 * Finché resta `false` il sito mostra solo la lista d'attesa e l'endpoint
 * di prenotazione rifiuta ogni richiesta. Passare a `true` quando si è
 * pronti ad aprire davvero le prenotazioni.
 */
export const BOOKING_LIVE = true;
export const BOOKING_END_DATE = "2027-03-31";

export const TIMEZONE = "Europe/Rome";

/**
 * Zona del locale mostrata nel sito e nelle email. L'indirizzo esatto non si
 * pubblica: lo comunichiamo ai clienti prima dell'apertura.
 */
export const VENUE_AREA = "Madonna dell'Olmo, Cuneo";
export const VENUE_ADDRESS_NOTE = "L'indirizzo esatto te lo comunichiamo prima dell'apertura.";

/**
 * Calendario delle feste. Basta modificare queste tre liste per cambiare
 * chiusure straordinarie, aperture extra e giornate con orario ridotto.
 * (23 e 30 dicembre e 6 gennaio sono mercoledì: già aperti di regola.)
 */
/** Giorni di chiusura straordinaria. */
export const CLOSED_DATES: string[] = [];
/** Giorni di apertura extra, fuori dai giorni normali (lunedì e martedì delle feste). */
export const EXTRA_OPEN_DATES = ["2026-12-28", "2026-12-29", "2027-03-29"];
/**
 * Giorni con prezzo diverso: data → moltiplicatore del totale.
 * Natale e Capodanno in promo: 0.8 = 20% in meno (prima era prezzo doppio).
 */
export const PRICE_MULTIPLIERS: Record<string, number> = {
  "2026-12-24": 0.8,
  "2026-12-25": 0.8,
  "2026-12-31": 0.8,
  "2027-01-01": 0.8,
};

/**
 * Orari già occupati da prenotazioni prese fuori dal sito (telefono, WhatsApp,
 * prevendita): data → orari di inizio. Il calendario li mostra come "occupato"
 * per tutti e il sito non li vende. Per liberarne uno basta toglierlo da qui.
 */
export const RESERVED_SLOTS: Record<string, string[]> = {
  "2026-12-19": ["15:20", "18:00", "20:40"],
  "2026-12-20": ["15:20", "20:00"],
  "2026-12-23": ["18:40"],
  "2026-12-24": ["14:00", "14:15", "14:30", "14:45"], // prenotato dalle 14 alle 15
  "2026-12-25": ["14:00"],
  "2026-12-26": ["17:20"],
  "2026-12-29": ["15:00", "15:15", "15:30", "15:45"], // 15:00–16:00
  "2026-12-30": ["14:00", "14:15", "14:30", "14:45", "15:00", "15:15"], // 14:00–15:30
};

/** Giorni già completi: tutti gli orari risultano occupati. */
export const FULL_DATES: string[] = [];

/** Una sessione già occupata: orario di inizio e durata in minuti (pacchetto + extra). */
export interface HeldSession {
  time: string;
  minutes: number;
}

/** Durata di una prenotazione: minuti del pacchetto più gli eventuali minuti extra. */
export function bookingMinutes(packageId: string, extraMinutes = 0): number {
  return (getPackage(packageId)?.minutes ?? SESSION_MINUTES) + (extraMinutes || 0);
}

/** Minuti in cui la stanza è impegnata: dall'inizio alla fine della sessione (più gli eventuali margini). */
export function busyRange(time: string, minutes: number): [number, number] | null {
  const start = minutesFromTime(time);
  if (start === null) return null;
  return [start - BUFFER_BEFORE_MINUTES, start + minutes + BUFFER_AFTER_MINUTES];
}

/** Vero se una sessione di `minutes` minuti alle `time` si sovrappone, margini compresi, a una di `sessions`. */
export function overlapsAny(time: string, minutes: number, sessions: HeldSession[]): boolean {
  const range = busyRange(time, minutes);
  if (!range) return true;
  return sessions.some((session) => {
    const other = busyRange(session.time, session.minutes);
    return other !== null && range[0] < other[1] && other[0] < range[1];
  });
}

/**
 * Vero se l'orario è bloccato da una prenotazione presa fuori dal sito (vale per
 * tutte le stanze, con gli stessi margini di una sessione da 15 minuti) o se il
 * giorno è già completo.
 */
export function isReservedSlot(date: string, time: string, minutes: number = SESSION_MINUTES): boolean {
  // Il 27 la fascia prima delle 17 è già prenotata, compreso il riassetto.
  if (date === "2026-12-27" && time >= "14:00" && time < "17:00") return true;
  if (FULL_DATES.includes(date)) return true;
  const reserved = (RESERVED_SLOTS[date] ?? []).map((start) => ({ time: start, minutes: SESSION_MINUTES }));
  return overlapsAny(time, minutes, reserved);
}

export function priceMultiplierFor(date: string): number {
  return PRICE_MULTIPLIERS[date] ?? 1;
}

/** Giornate con apertura posticipata: data → orario di apertura in minuti. */
export const LATE_OPENING: Record<string, number> = {
};

/** Giornate con chiusura anticipata: data → orario di chiusura in minuti. */
export const EARLY_CLOSING: Record<string, number> = {
  "2026-12-27": 21 * 60,
  "2026-12-24": 19 * 60,
  "2026-12-31": 19 * 60,
};

/** Acconto online obbligatorio: 5 € a persona, il resto si salda in sede. */
export const DEPOSIT_CENTS_PER_PERSON = 500;
export const DEPOSIT_CURRENCY = "eur";
/** Quanto resta bloccata una fascia in attesa del pagamento dell'acconto. */
export const HOLD_MINUTES = 30;

export type RoomId = "singola" | "doppia" | "festa";

export interface Room {
  id: RoomId;
  name: string;
  minPeople: number;
  maxPeople: number;
}

/** Le tre stanze fisiche: ognuna si prenota una volta per fascia oraria. */
export const ROOMS: Room[] = [
  { id: "singola", name: "Stanza Singola", minPeople: 1, maxPeople: 1 },
  { id: "doppia", name: "Stanza Doppia", minPeople: 1, maxPeople: 2 },
  { id: "festa", name: "Sala Festa", minPeople: 3, maxPeople: 5 },
];

export type PackageId = "light" | "base" | "plus" | "extreme";

export interface Package {
  id: PackageId;
  name: string;
  /** Durata della sessione in minuti (15 per tutti i pacchetti). */
  minutes: number;
  /** Prezzo a persona, in centesimi. */
  priceCents: number;
  /** Oggetti a persona: piccoli, medi, grandi. */
  small: number;
  medium: number;
  large: number;
  contents: string;
  /** Quanto scende il prezzo a testa per ogni persona in più (predefinito GROUP_STEP_CENTS). */
  groupStepCents?: number;
}

/**
 * Pacchetti, prezzo a persona: stessa durata, cambiano gli oggetti da rompere.
 * Gli oggetti sono per sessione (non a persona): ogni persona in più aggiunge solo
 * 5 oggetti piccoli, medi e grandi restano quelli del pacchetto.
 */
export const PACKAGES: Package[] = [
  { id: "light", name: "Light", minutes: 10, priceCents: 2900, small: 10, medium: 0, large: 0, contents: "10 oggetti piccoli", groupStepCents: 300 },
  { id: "base", name: "Plus", minutes: SESSION_MINUTES, priceCents: 4000, small: 15, medium: 1, large: 0, contents: "15 oggetti piccoli + 1 medio" },
  { id: "plus", name: "Pro", minutes: SESSION_MINUTES, priceCents: 6000, small: 30, medium: 2, large: 0, contents: "30 oggetti piccoli + 2 medi" },
  { id: "extreme", name: "Ultra", minutes: SESSION_MINUTES, priceCents: 9000, small: 40, medium: 3, large: 2, contents: "40 oggetti piccoli + 3 medi + 2 grandi" },
];

/** Persone ammesse per prenotazione e stanze adatte, in ordine di preferenza. */
export const MAX_PEOPLE = 5;
export function candidateRoomsFor(people: number): RoomId[] {
  if (people === 1) return ["singola", "doppia"];
  if (people === 2) return ["doppia"];
  if (people >= 3 && people <= MAX_PEOPLE) return ["festa"];
  return [];
}

export const DEFAULT_PACKAGE: PackageId = "base";
/** Il prezzo a testa scende di 5 € per ogni persona in più (Plus: 40, 35, 30, 25, 20 € a testa). */
export const GROUP_STEP_CENTS = 500;
/**
 * Il prezzo a testa scende fino a 5 persone, poi resta fermo. Oltre 5 si va
 * solo con il buono regalo (fino a 20): es. Plus 20 € a testa da 5 in su.
 */
export const GROUP_PRICE_MAX_PEOPLE = 5;
/** Extra a tendina in prenotazione: minuti in più e oggetti grandi in più. */
/** Tempo in più: minuti → prezzo in centesimi (per sessione, non a persona). */
export const EXTRA_MINUTES_PRICES: Record<number, number> = { 5: 1000, 10: 2000, 15: 1200, 20: 1500, 60: 5000 };
export const EXTRA_MINUTES_OPTIONS = [0, ...Object.keys(EXTRA_MINUTES_PRICES).map(Number)];
export const EXTRA_BIG_MAX = 3;
export const EXTRA_BIG_CENTS = 2500;

export interface Extras {
  minutes: number;
  big: number;
}

export function isValidExtras(extras: Extras): boolean {
  return (
    EXTRA_MINUTES_OPTIONS.includes(extras.minutes) &&
    Number.isInteger(extras.big) &&
    extras.big >= 0 &&
    extras.big <= EXTRA_BIG_MAX
  );
}

export function extrasCents(extras: Extras): number {
  return (EXTRA_MINUTES_PRICES[extras.minutes] ?? 0) + extras.big * EXTRA_BIG_CENTS;
}

/** Descrizione breve degli extra, vuota se non ce ne sono. */
export function extrasLabel(extras: Extras): string {
  const parts: string[] = [];
  if (extras.minutes) parts.push(`+${extras.minutes} min`);
  if (extras.big) parts.push(`${extras.big} ${extras.big === 1 ? "oggetto grande" : "oggetti grandi"} in più`);
  return parts.join(" · ");
}

/** Oggetti piccoli aggiunti per ogni persona in più. */
export const SMALL_PER_EXTRA_PERSON = 5;

/** Oggetti della sessione per un gruppo di `people` persone, es. "20 oggetti piccoli + 1 medio". */
export function packageContentsFor(pkg: Package, people: number): string {
  const extraPeople = Math.max(0, people - 1);
  const parts = [`${pkg.small + SMALL_PER_EXTRA_PERSON * extraPeople} oggetti piccoli`];
  if (pkg.medium) parts.push(`${pkg.medium} ${pkg.medium === 1 ? "medio" : "medi"}`);
  if (pkg.large) parts.push(`${pkg.large} ${pkg.large === 1 ? "grande" : "grandi"}`);
  return parts.join(" + ");
}

export function getPackage(packageId: string): Package | undefined {
  return PACKAGES.find((pkg) => pkg.id === packageId);
}

export const ROOM_IDS = ROOMS.map((room) => room.id);

export function getRoom(roomId: string): Room | undefined {
  return ROOMS.find((room) => room.id === roomId);
}

/** Acconto totale, in centesimi, per una prenotazione da `people` persone. */
export function depositCentsFor(people: number): number {
  return people * DEPOSIT_CENTS_PER_PERSON;
}

/** Prezzo a testa, in centesimi, per un gruppo di `people` persone. */
export function perPersonCentsFor(packageId: string, people: number): number {
  const pkg = getPackage(packageId);
  if (!pkg || !Number.isInteger(people) || people < 1) return 0;
  return pkg.priceCents - (pkg.groupStepCents ?? GROUP_STEP_CENTS) * (Math.min(people, GROUP_PRICE_MAX_PEOPLE) - 1);
}

/** Prezzo della sessione, in centesimi: prezzo a testa per il numero di persone. */
export function priceCentsFor(packageId: string, people: number): number {
  return perPersonCentsFor(packageId, people) * people;
}

/** Totale della prenotazione: pacchetto per le persone, più gli extra, per il moltiplicatore del giorno. */
export function totalCentsFor(packageId: string, people: number, extras: Extras, date?: string): number {
  const base = priceCentsFor(packageId, people);
  if (!base) return 0;
  // Arrotondato al centesimo: con lo sconto (es. ×0.8) Stripe vuole un intero.
  return Math.round((base + extrasCents(extras)) * (date ? priceMultiplierFor(date) : 1));
}

/**
 * Codici sconto da dare a mano a singoli clienti. Si scrivono nello stesso
 * campo del buono regalo. `people`: vale solo per quel numero di persone;
 * `maxUses`: quante prenotazioni (confermate o in pagamento) possono usarlo.
 */
export interface DiscountCode {
  percent: number;
  people?: number;
  maxUses: number;
  /** Se c'è, il codice vale solo per sessioni in questo intervallo (AAAA-MM-GG, estremi inclusi). */
  validFrom?: string;
  validTo?: string;
  /** Frase mostrata al cliente quando la data della sessione è fuori dall'intervallo. */
  validLabel?: string;
}
export const DISCOUNT_CODES: Record<string, DiscountCode> = {
  "SQUAD4-K7": { percent: 10, people: 4, maxUses: 1 },
  NATALE20: {
    percent: 20,
    maxUses: 1000,
    validFrom: "2027-01-01",
    validTo: "2027-02-28",
    validLabel: "dal 1° gennaio al 28 febbraio 2027",
  },
};

/**
 * Promo di Natale: chi fa la sessione dal 23 al 31 dicembre riceve nella mail
 * di conferma il codice NATALE20, 20% in meno sul prossimo ingresso.
 */
export const CHRISTMAS_PROMO = { code: "NATALE20", percent: 20, from: "2026-12-23", to: "2026-12-31" };
export function isChristmasPromoDate(date: string): boolean {
  return date >= CHRISTMAS_PROMO.from && date <= CHRISTMAS_PROMO.to;
}

export function findDiscountCode(input: string): (DiscountCode & { code: string }) | null {
  const code = input.trim().toUpperCase().replace(/\s+/g, "");
  const found = DISCOUNT_CODES[code];
  return found ? { code, ...found } : null;
}

/** Totale scontato, arrotondato al centesimo (es. 160 € −10% = 144 €). */
export function discountedCents(totalCents: number, percent: number): number {
  return Math.round((totalCents * (100 - percent)) / 100);
}

/** Segno lasciato nelle note della prenotazione: serve a contare gli utilizzi del codice. */
export function discountNoteMarker(code: string): string {
  return `🏷️ Codice ${code}`;
}

/** Importo come nel sito: €40, €145, oppure €12,50 se ci sono centesimi. */
export function formatEuro(cents: number): string {
  return cents % 100 ? `€${(cents / 100).toFixed(2).replace(".", ",")}` : `€${cents / 100}`;
}

function toTime(minutes: number): string {
  const normalized = minutes % (24 * 60);
  const hours = Math.floor(normalized / 60);
  return `${String(hours).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
}

export function minutesFromTime(time: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Giorno della settimana di una data `YYYY-MM-DD` (0 = domenica). */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function isOpenDay(date: string): boolean {
  if (CLOSED_DATES.includes(date)) return false;
  if (EXTRA_OPEN_DATES.includes(date)) return true;
  return OPEN_WEEKDAYS.includes(weekdayOf(date));
}

/**
 * Orario di chiusura del giorno: chiusura anticipata nelle vigilie,
 * mezzanotte nel weekend, 22:00 negli altri giorni.
 */
export function closingMinutesFor(date: string): number {
  if (EARLY_CLOSING[date]) return EARLY_CLOSING[date];
  return LATE_WEEKDAYS.includes(weekdayOf(date)) ? LATE_CLOSING_MINUTES : CLOSING_MINUTES;
}

export function closingTimeFor(date: string): string {
  return toTime(closingMinutesFor(date));
}

/**
 * Tutti gli orari di inizio possibili nella giornata indicata, ogni 15 minuti.
 * Mer–Ven: 14:00 … 21:45. Sab–Dom: 14:00 … 23:45. Lun e Mar: nessuno.
 * Quelli troppo vicini a una prenotazione li esclude il controllo dei margini.
 */
export function slotTimesFor(date: string): string[] {
  if (!isOpenDay(date)) return [];
  const closing = closingMinutesFor(date);
  const slots: string[] = [];
  const opening = LATE_OPENING[date] ?? OPENING_MINUTES;
  for (let start = opening; start + SESSION_MINUTES <= closing; start += SLOT_STEP_MINUTES) {
    slots.push(toTime(start));
  }
  return slots;
}

/** Orario di fine della sessione che inizia a `time` (durata del pacchetto, se indicata). */
export function slotEndTime(time: string, minutes: number = SESSION_MINUTES): string {
  const start = minutesFromTime(time);
  if (start === null) return time;
  return toTime(start + minutes);
}

/** Data e ora correnti nel fuso orario del locale, come stringhe confrontabili. */
export function nowInTimezone(): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");

  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${hour}:${get("minute")}`,
  };
}

export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

/** Primo giorno prenotabile: l'apertura, oppure oggi se l'apertura è già passata. */
export function firstBookableDate(today = nowInTimezone().date): string {
  return today > BOOKING_OPEN_DATE ? today : BOOKING_OPEN_DATE;
}

export function lastBookableDate(): string {
  return BOOKING_END_DATE;
}

/** Primo giorno prenotabile in cui siamo effettivamente aperti (per il calendario). */
export function firstOpenBookableDate(today = nowInTimezone().date): string {
  let date = firstBookableDate(today);
  for (let i = 0; i < 7 && !isOpenDay(date); i++) date = addDays(date, 1);
  return date;
}

/** Motivo per cui una data non è prenotabile, oppure `null` se va bene. */
export function dateRejectionReason(date: string): string | null {
  if (!isValidDate(date)) return "Data non valida.";
  const { date: today } = nowInTimezone();
  if (date < firstBookableDate(today)) {
    return `Le prenotazioni sono disponibili a partire dal ${formatDateIt(firstBookableDate(today))}.`;
  }
  if (date > lastBookableDate()) {
    return "Le prenotazioni sono aperte fino al 31 marzo 2027 incluso.";
  }
  if (CLOSED_DATES.includes(date)) {
    return "In questo giorno siamo chiusi per le feste. Scegli un'altra data.";
  }
  if (!isOpenDay(date)) {
    return "Il lunedì e il martedì siamo chiusi. Siamo aperti dal mercoledì alla domenica.";
  }
  return null;
}

/** Una fascia è passata se è oggi e l'orario di inizio è già trascorso. */
export function isSlotInPast(date: string, time: string): boolean {
  const now = nowInTimezone();
  if (date > now.date) return false;
  if (date < now.date) return true;
  return time <= now.time;
}

const MONTHS_IT = [
  "gennaio",
  "febbraio",
  "marzo",
  "aprile",
  "maggio",
  "giugno",
  "luglio",
  "agosto",
  "settembre",
  "ottobre",
  "novembre",
  "dicembre",
];

const WEEKDAYS_IT = [
  "domenica",
  "lunedì",
  "martedì",
  "mercoledì",
  "giovedì",
  "venerdì",
  "sabato",
];

export function formatDateIt(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  const weekday = WEEKDAYS_IT[parsed.getUTCDay()];
  return `${weekday} ${parsed.getUTCDate()} ${MONTHS_IT[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`;
}

/** Riepilogo degli orari mostrato nel sito e nelle email. */
export const OPENING_HOURS_LABEL =
  "Mercoledì–venerdì 14:00–22:00 · Sabato e domenica 14:00–00:00 · Lunedì e martedì chiusi salvo festività e aperture speciali";

/** Avviso sulle feste mostrato nel sito e nelle email. */
export const HOLIDAY_HOURS_LABEL =
  "Feste: aperti anche lunedì 28 e martedì 29 dicembre · 24 e 31 dicembre fino alle 19:00 · 24, 25, 31 dicembre e 1° gennaio sessioni al 20% in meno";
