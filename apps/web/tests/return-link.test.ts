import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReturnLink } from '../hooks/useReturnLink';

test('a return link only ever points within BEES', () => {
  assert.deepEqual(parseReturnLink(JSON.stringify({ href: '/ems/lifecycle/attendance-leave', label: 'Back to EMS' })),
    { href: '/ems/lifecycle/attendance-leave', label: 'Back to EMS' });
  for (const href of ['https://evil.example', '//evil.example', 'javascript:alert(1)', 42])
    assert.equal(parseReturnLink(JSON.stringify({ href, label: 'x' })), null, String(href));
  assert.equal(parseReturnLink('not json'), null);
  assert.equal(parseReturnLink(null), null);
  assert.equal(parseReturnLink(JSON.stringify({ href: '/ems' }))?.label, 'Back');
});
