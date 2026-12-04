import assert from 'node:assert/strict';
import test from 'node:test';
import { loadCachedCourses, saveCachedCourses } from './courseCache.js';

test('old shared-department cache is discarded and corrected sections are cached', () => {
  const previous = globalThis.localStorage;
  let saved = JSON.stringify({ version: 1, term: { id: 1 }, courses: [{ dept: '식품공학전공' }] });
  globalThis.localStorage = {
    getItem: () => saved,
    setItem: (_key, value) => { saved = value; },
  };
  try {
    assert.equal(loadCachedCourses(), null);
    const courses = [{ id: 1, dept: '미생물학과' }, { id: 2, dept: '환경공학전공' }];
    saveCachedCourses({ id: 1 }, courses);
    assert.deepEqual(loadCachedCourses().courses, courses);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});
