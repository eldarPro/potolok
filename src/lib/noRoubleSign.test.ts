import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Money is shown through lib/format and lib/money in the project's or master's
// currency; a «₽» typed into code would show roubles to everyone.

const SRC = join(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

describe('no hard-coded rouble sign', () => {
  it('code shows money only through the formatters', () => {
    const found = files(SRC).flatMap(f => readFileSync(f, 'utf8').split('\n')
      .map((line, i) => ({ line: line.trim(), at: `${f.slice(SRC.length + 1)}:${i + 1}` }))
      .filter(({ line }) => line.includes('₽') && !/^(\/\/|\*|\/\*)/.test(line))
      .map(x => x.at));
    expect(found).toEqual([]);
  });
});
