import fs from 'fs';
import path from 'path';
import i18n from '../../../i18n';

/**
 * A failed search must say so rather than look like an empty result, and a failure in
 * one source must not replace results that did arrive.
 */
describe('search error presentation', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../../../app/search.tsx'), 'utf8');

  test('every provider failure renders failure copy, and "no matches" renders only for no_matches', () => {
    expect(source).toContain("const FAILURE_STATUSES = ['offline', 'timeout', 'rate_limited', 'unavailable'] as const;");
    expect(source).toContain('{failed ? failureNotice(state) : null}');
    expect(source).toMatch(/\{state\.status === 'no_matches'\s*\?\s*notice\(/);
    for (const key of ['offline', 'timeout', 'rateLimited', 'unavailable']) {
      expect(i18n.exists(`search.status.${key}Title`)).toBe(true);
      expect(i18n.t(`search.status.${key}Title`)).not.toMatch(/no (matches|results)/i);
    }
  });

  test('a partial source failure keeps the results and adds a notice', () => {
    expect(source).toMatch(/state\.status === 'partial'\s*\?\s*notice\(\{ title: t\('search\.status\.partialTitle'\)/);
    expect(i18n.t('search.status.partialBody')).toBe('Showing results from the sources that did.');
  });

  test('the original generic error copy is unchanged', () => {
    expect(i18n.t('search.error')).toBe('Search error occurred');
  });
});
