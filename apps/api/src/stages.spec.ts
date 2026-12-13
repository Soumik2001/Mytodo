import { memberMayMove } from './stages.js';

describe('memberMayMove', () => {
  it('lets a member start work and hand it in', () => {
    expect(memberMayMove('todo', 'active')).toBe(true);
    expect(memberMayMove('active', 'review')).toBe(true);
    expect(memberMayMove('active', 'active')).toBe(true); // e.g. Revision back to In Progress
  });

  it('keeps approving, finishing, pausing and un-submitting for managers', () => {
    expect(memberMayMove('review', 'done')).toBe(false);
    expect(memberMayMove('active', 'done')).toBe(false);
    expect(memberMayMove('todo', 'hold')).toBe(false);
    expect(memberMayMove('review', 'active')).toBe(false);
    expect(memberMayMove('done', 'active')).toBe(false);
    expect(memberMayMove('active', 'todo')).toBe(false);
  });
});
