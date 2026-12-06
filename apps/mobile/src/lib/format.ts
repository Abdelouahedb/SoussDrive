const dayFmt = new Intl.DateTimeFormat('fr-MA', { weekday: 'long', day: 'numeric', month: 'long' });
const timeFmt = new Intl.DateTimeFormat('fr-MA', { hour: '2-digit', minute: '2-digit' });

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** « Aujourd’hui à 14:30 », « Demain à 08:00 » ou « samedi 29 novembre à 09:15 ». */
export function formatDeparture(iso: string | Date): string {
  const d = new Date(iso);
  const diffDays = Math.round((startOfDay(d) - startOfDay(new Date())) / 86_400_000);
  const day = diffDays === 0 ? 'Aujourd’hui' : diffDays === 1 ? 'Demain' : diffDays === -1 ? 'Hier' : dayFmt.format(d);
  return `${day} à ${timeFmt.format(d)}`;
}

const shortMonths = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « 4 déc. à 09:15 » : jour sans zéro initial, mois abrégé en français (sans Intl). */
export function formatShortDate(iso: string | Date): string {
  const d = new Date(iso);
  return `${d.getDate()} ${shortMonths[d.getMonth()]} à ${timeFmt.format(d)}`;
}

export function formatTime(iso: string | Date): string {
  return timeFmt.format(new Date(iso));
}

export function formatMad(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')} MAD`;
}

export function formatKm(n: number): string {
  return `${n < 10 ? n.toFixed(1).replace('.', ',') : Math.round(n)} km`;
}

/** Numéro +212612345678 affiché 06 12 34 56 78. */
export function formatPhone(p: string): string {
  const local = p.replace(/^\+212/, '0');
  return local.replace(/(\d{2})(?=\d)/g, '$1 ').trim();
}

export function plural(n: number, one: string, many: string) {
  return `${n} ${n > 1 ? many : one}`;
}

/** « 7 min » ou « 1 h 05 ». */
export function formatDuration(min: number | null | undefined): string | null {
  if (min === null || min === undefined) return null;
  if (min < 60) return `${Math.max(1, Math.round(min))} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${String(Math.round(min % 60)).padStart(2, '0')}`;
}

/** « 45 min sur place », « 1 h 30 sur place », « 7 h sur place ». */
export function formatOnSite(min: number): string {
  const total = Math.max(0, Math.round(min));
  if (total < 60) return `${total} min sur place`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h sur place` : `${h} h ${String(m).padStart(2, '0')} sur place`;
}

/** « À 3,4 km de vous, environ 7 min ». */
export function formatAway(km: number | null | undefined, min: number | null | undefined, who = 'de vous'): string | null {
  if (km === null || km === undefined) return null;
  const d = km < 0.1 ? 'Sur place' : `À ${formatKm(km)} ${who}`;
  const t = formatDuration(min);
  return t && km >= 0.1 ? `${d}, environ ${t}` : d;
}

/**
 * Saisie d'un numéro marocain, groupé par paires pendant la frappe :
 * « 0612345678 » → « 06 12 34 56 78 », « +212612345678 » → « +212 6 12 34 56 78 ».
 * On ne garde que les chiffres (et le « + » du début), dans la limite d'un numéro complet.
 */
export function formatPhoneInput(raw: string): string {
  const intl = raw.trim().startsWith('+');
  const digits = raw.replace(/\D/g, '');
  if (intl) {
    const d = digits.slice(0, 12); // 212 + 9 chiffres
    const cc = d.slice(0, 3);
    const rest = d.slice(3);
    const first = rest.slice(0, 1);
    const pairs = rest.slice(1).match(/.{1,2}/g) ?? [];
    return ['+' + cc, first, ...pairs].filter((x) => x && x !== '+').join(' ');
  }
  return (digits.slice(0, 10).match(/.{1,2}/g) ?? []).join(' ');
}
