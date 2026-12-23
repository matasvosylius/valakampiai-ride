import { expect, it } from 'vitest';
import { MARKS, label, reached } from '../src/visits';

it('tells each length of a visit once, however the seconds come in', () => {
  const told: number[] = [];
  let at = 0;
  for (let i = 0; at < 4000; i++) { const next = at + (i % 3 ? 5 : 14.9); told.push(...reached(at, next)); at = next; }
  expect(told).toEqual([...MARKS]);
  expect(reached(60, 65)).toEqual([]);
  expect(MARKS.map(label)).toEqual([...MARKS.map(label)].sort()); // so that the list in the statistics is in order
});
