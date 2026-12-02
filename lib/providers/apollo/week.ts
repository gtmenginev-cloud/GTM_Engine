/** Monday of the week in UTC, as `smart_datetime_week` keys are read: "YYYY-MM-DD". */
export function weekStart(iso: string) {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
