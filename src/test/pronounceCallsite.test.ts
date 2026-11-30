// Spec 27 §7 — the press-only rule, structurally. The behaviour tests
// (query/__tests__/usePronounce.test.tsx) prove the hook only calls on press;
// this guard proves nothing ELSE calls at all. A screen that "warms" audio on
// mount, a prefetch in a list, a query that refetches on focus: each would add
// a call site here and turn this red.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(__dirname, '..');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === '__tests__' ? [] : walk(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

const files = walk(SRC).map((p) => ({ rel: relative(SRC, p).split('\\').join('/'), src: readFileSync(p, 'utf8') }));

describe('press-only pronunciation (27 §7)', () => {
  it('getPronunciation( appears only in the hook and the DataSource implementations', () => {
    const allowed = new Set(['query/pronounce.ts', 'data/DataSource.ts', 'data/mock.ts', 'data/supabase/SupabaseDataSource.ts']);
    const offenders = files.filter((f) => /getPronunciation\s*\(/.test(f.src) && !allowed.has(f.rel)).map((f) => f.rel);
    expect(offenders).toEqual([]);
  });

  it('the hook calls it exactly once, as a useMutation mutationFn (never a query)', () => {
    const hooks = files.find((f) => f.rel === 'query/pronounce.ts')!.src;
    expect(hooks.match(/ds\.getPronunciation\(/g)).toHaveLength(1);
    expect(hooks).toMatch(/useMutation\(\{\s*mutationFn: \(r: PronounceRef\) => ds\.getPronunciation\(r\),\s*retry: 0,/);
  });

  it('expo-audio is imported only by lib/audio.ts', () => {
    const offenders = files.filter((f) => /from 'expo-audio'|require\('expo-audio'\)/.test(f.src) && f.rel !== 'lib/audio.ts').map((f) => f.rel);
    expect(offenders).toEqual([]);
  });

  it('nothing outside the hook drives playback directly', () => {
    const offenders = files
      .filter((f) => /from '@\/lib\/audio'/.test(f.src) && f.rel !== 'query/pronounce.ts')
      .map((f) => f.rel);
    expect(offenders).toEqual([]);
  });
});
