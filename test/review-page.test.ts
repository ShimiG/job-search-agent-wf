import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PAGE } from '../src/review/page.ts';

describe('review page', () => {
  it('ships a client script that parses', () => {
    const script = PAGE.split('<script>')[1]!.split('</script>')[0]!;
    assert.doesNotThrow(() => new Function(script));
  });

  it('sorts the shortlist by date, score or name', () => {
    const source = PAGE.match(/function sorted\(list, by\) \{[\s\S]*?\n  \}/)![0];
    const sorted = new Function(`return (${source})`)() as (list: unknown[], by: string) => Array<{ id: number }>;
    // In the order the server sends: newest day first.
    const list = [
      { id: 1, title: 'platform engineer', company: 'Zeta', score: 70 },
      { id: 2, title: 'Backend Engineer', company: 'Beta', score: null },
      { id: 3, title: 'Platform Engineer', company: 'Acme', score: 90 },
      { id: 4, title: 'Backend Engineer', company: 'Acme', score: 70 },
      { id: 5, title: 'AI Engineer', company: 'Beta', score: 0 },
    ];
    const ids = (by: string) => sorted(list, by).map((j) => j.id);
    assert.deepEqual(ids('date'), [1, 2, 3, 4, 5]);
    assert.deepEqual(ids('score'), [3, 1, 4, 5, 2], 'ties stay newest first, unscored last');
    assert.equal(ids('name')[0], 5);
    assert.deepEqual(ids('name').slice(1, 3), [4, 2], 'same title: by company');
    assert.deepEqual(list.map((j) => j.id), [1, 2, 3, 4, 5], 'the original list is untouched');
  });
});
