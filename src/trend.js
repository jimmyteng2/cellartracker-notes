// Score trend for the chart: yearly averages when there are enough scores, otherwise every score.

const SOLID_YEAR = 5; // scores a year needs to count as solid
const MIN_SOLID_YEARS = 4;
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
  if (years.filter((y) => y.count >= SOLID_YEAR).length >= MIN_SOLID_YEARS) return { type: "yearly", points: years };
  return { type: "scores", points: scored.map((n) => ({ date: n.tasting_date, score: n.score })) };
}
