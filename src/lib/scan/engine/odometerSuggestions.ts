import type { OdometerRead } from './read';

/** Review-only readings. History can rank optical alternatives, never invent
 * an unobserved digit or turn an uncertain result into an automatic read. */
export function odometerSuggestions(reads: readonly OdometerRead[], previous?: number | null): string[] {
  if (!Number.isSafeInteger(previous) || !previous || previous < 1000) return [];
  const width = String(previous).length;
  const plausible = (value: string) => /^\d{4,7}$/.test(value) && Number(value) >= previous && Number(value) <= previous + 1500;
  const scores = new Map<string, number>();
  const add = (value: string, optical: number) => {
    if (!plausible(value) || value.length !== width || optical < .12) return;
    // A nearby reading breaks close optical ties, not a strong visual signal.
    const score = optical * (1 - Math.min(.18, (Number(value) - previous) / 8500));
    scores.set(value, Math.max(score, scores.get(value) ?? 0));
  };
  for (const { word, text } of reads) {
    if (word.dot !== null || word.adjacentInk || word.fit < .78 || word.digits !== text ||
      text.length !== width || word.cells.length !== width) continue;
    const optical = word.fit * Math.exp(word.cells.reduce((sum, cell) =>
      sum + Math.log(Math.max(.001, cell.fit * cell.options[0].p)), 0) / width);
    add(text, optical);
    for (const [i, cell] of word.cells.entries()) {
      for (const option of cell.options.slice(1, 3)) {
        if (!/^\d$/.test(option.digit) || option.p < .12 || option.p < cell.options[0].p * .2) continue;
        add(text.slice(0,i) + option.digit + text.slice(i+1),
          optical * Math.sqrt(option.p / cell.options[0].p));
      }
    }
  }
  return [...scores].sort((a,b) => b[1]-a[1]).slice(0,3).map(([value]) => value);
}
