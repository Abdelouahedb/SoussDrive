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
