import { describe, expect, it } from 'vitest';
import { findMentions } from './mentions.js';

const team = [
  { id: 1, name: 'Sam' },
  { id: 2, name: 'Samir Khan' },
  { id: 3, name: 'Priya Nair' },
];

describe('findMentions', () => {
  it('finds a full name after @, whatever the capitals', () => {
    expect(findMentions('hi @priya nair, can you look?', team)).toEqual([3]);
  });
  it('does not treat a shorter name as a mention of a longer one', () => {
    expect(findMentions('@Samir Khan please check', team)).toEqual([2]);
    expect(findMentions('@Sam and @Samir Khan', team)).toEqual([1, 2]);
  });
  it('ignores a name with no @ and an @ with no known name', () => {
    expect(findMentions('Priya Nair said @nobody', team)).toEqual([]);
  });
});
