// Prints the generated maps for a run of dates, with timings.
//   npm run walks -- 2026-12-03 14
import { addDays, utcDate, weekdayName } from '../src/shared/dates.ts';
import { generateWithInfo } from '../src/shared/generator.ts';
import { OBJECT_INFO } from '../src/shared/puzzle.ts';

const start = process.argv[2] ?? utcDate(new Date());
const days = Number(process.argv[3] ?? 7);
const show = process.argv.includes('--maps');

for (let i = 0; i < days; i++) {
  const date = addDays(start, i);
  const t0 = performance.now();
  const { puzzle: p, attempt, passed } = generateWithInfo(date);
  const ms = performance.now() - t0;
  console.log(
    `${date} ${weekdayName(date).slice(0, 3)} #${p.number} ${p.title} | ${p.size}x${p.size} things=${p.objects.length} ` +
      `leash=${p.leash} all=${p.allSteps} par=${p.par}/${p.total} sets=${p.perfectSets} route=${p.perfectRoute.length - 1} try=${attempt}${passed ? '' : ' FALLBACK'} | ${ms.toFixed(0)} ms`,
  );
  if (show) {
    const byCell = new Map(p.objects.map((o) => [o.cell, OBJECT_INFO[o.kind].value]));
    const onRoute = new Set(p.perfectRoute);
    for (let r = 0; r < p.size; r++) {
      let line = '   ';
      for (let c = 0; c < p.size; c++) {
        const cell = r * p.size + c;
        const ch = p.cells[cell] ?? '?';
        if (ch === 'o') line += String(byCell.get(cell) ?? '?');
        else if (ch === 'H') line += 'H';
        else if (onRoute.has(cell)) line += '*';
        else line += ch;
        line += ' ';
      }
      console.log(line);
    }
  }
}
