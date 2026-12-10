import { describe, expect, it } from 'vitest';
import { safeNext } from '@/lib/auth';
import { csvCell } from '@/lib/util';

describe('safeNext (post-login redirect)', () => {
  it('keeps same-site paths', () => {
    expect(safeNext('/dashboard/alerts/new')).toBe('/dashboard/alerts/new');
    expect(safeNext('/search?q=solar%20panels#top')).toBe('/search?q=solar%20panels#top');
    expect(safeNext('/%09/evil.example')).toBe('/%09/evil.example'); // still encoded → a path on this site
  });
  it('rejects anything a browser could resolve to another origin', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '/\n/evil.example', ' /x', 'javascript:alert(1)', '', null, 42]) {
      expect(safeNext(bad), String(bad)).toBe('/dashboard');
    }
  });
});

describe('csvCell', () => {
  it('neutralises spreadsheet formulas and quotes properly', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toMatch(/^"'=/);
    expect(csvCell('+1')).toMatch(/^"?'\+1/);
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
  });
});
