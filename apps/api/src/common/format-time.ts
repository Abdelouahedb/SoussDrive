const hourFormat = new Intl.DateTimeFormat('fr-MA', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Africa/Casablanca',
});

/** Heure du Maroc sous la forme « 16:00 » (deux chiffres, 24 h, deux-points). */
export function formatHour(d: Date): string {
  return hourFormat
    .formatToParts(d)
    .map((p) => (p.type === 'literal' ? ':' : p.value))
    .join('');
}

/** Durée en français : « 50 min », « 2 h », « 2 h 59 ». */
export function formatDuration(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const rest = m % 60;
  return rest === 0 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 60)} h ${String(rest).padStart(2, '0')}`;
}
