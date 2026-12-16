// A team's task board is a list of stages the team defines itself. The app only needs to know
// each stage's kind (see db/schema.sql, table team_stages).
export const STAGE_KINDS = ['todo', 'active', 'review', 'done', 'hold', 'archived'] as const;

/** A task in an "archived" stage is deleted, with everything attached to it, after this many days there. */
export const ARCHIVE_DAYS = 15;
export type StageKind = (typeof STAGE_KINDS)[number];

// The web app turns these names into colours (apps/web/src/lib/data.ts, stageColors).
export const STAGE_COLORS = ['slate', 'sky', 'violet', 'orange', 'emerald', 'teal', 'zinc', 'rose', 'amber'] as const;

export type Stage = { id: number; name: string; color: string; kind: StageKind; position: number };

/** The client every team's list starts with, and the one a new task is filed under unless another is chosen. */
export const DEFAULT_CLIENT = 'Internal';

/** What every new team starts with. Keep in step with DEFAULT_STAGES in db/setup.mjs. */
export const DEFAULT_STAGES: [name: string, color: string, kind: StageKind][] = [
  ['Work Assigned', 'slate', 'todo'],
  ['In Progress', 'sky', 'active'],
  ['In Review', 'violet', 'review'],
  // With the client, so still open, but not counted as overdue while it waits.
  ['Submitted to Client', 'teal', 'hold'],
  ['Revision', 'orange', 'active'],
  ['On Hold', 'zinc', 'hold'],
  ['Completed', 'emerald', 'done'],
  ['Archived', 'rose', 'archived'],
];

/**
 * What a member may do with their own task: start it, move it between working stages, or hand
 * it in for review. Approving, sending back, finishing, pausing and archiving are for managers.
 */
export function memberMayMove(from: StageKind, to: StageKind) {
  return (from === 'todo' || from === 'active') && (to === 'active' || to === 'review');
}
