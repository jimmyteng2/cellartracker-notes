// Score trend for the chart: a line of yearly averages, or every score when they all fall in one year.

const MIN_SCORES = 3;

export function scoreTrend(allNotes) {
  const scored = (allNotes ?? [])
    .filter((n) => typeof n.score === "number" && /^\d{4}-\d{2}-\d{2}$/.test(n.tasting_date ?? ""))
    .sort((a, b) => a.tasting_date.localeCompare(b.tasting_date));
  if (scored.length < MIN_SCORES) return null;

  const byYear = new Map();
  for (const n of scored) {
    const year = Number(n.tasting_date.slice(0, 4));
    byYear.set(year, [...(byYear.get(year) ?? []), n.score]);
  }
  const years = [...byYear].map(([year, scores]) => ({
    year,
    average: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10,
    count: scores.length,
  }));
  if (years.length > 1) return { type: "yearly", points: years };
  return { type: "scores", points: scored.map((n) => ({ date: n.tasting_date, score: n.score })) };
}
