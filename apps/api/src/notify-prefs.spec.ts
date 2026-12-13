import { normalizePrefs } from './notify-prefs.js';

describe('normalizePrefs', () => {
  it('turns everything on for a user who never chose', () => {
    expect(normalizePrefs(null)).toEqual({ review: true, tasks: true, direct: true, team: true });
  });

  it('keeps only an explicit false as off and ignores unknown keys', () => {
    expect(normalizePrefs({ team: false, direct: 0, other: false })).toEqual({
      review: true,
      tasks: true,
      direct: true,
      team: false,
    });
  });
});
