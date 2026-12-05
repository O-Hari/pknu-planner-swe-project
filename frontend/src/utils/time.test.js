import assert from 'node:assert/strict';
import test from 'node:test';
import { toCourse } from './time.js';

test('sections sharing a course keep their own opening departments', () => {
  const course = { course_code: '105635', course_name: '캡스톤디자인', department: '식품공학전공' };
  const sections = [
    { id: 1, section_code: '101', department: '미생물학과', course },
    { id: 2, section_code: '102', department: '환경공학전공', course },
  ];
  const courses = sections.map(toCourse);

  assert.deepEqual(courses.map(c => c.dept), ['미생물학과', '환경공학전공']);
  assert.deepEqual(courses.filter(c => c.dept.includes('환경공학')).map(c => c.id), [2]);
});

test('an unknown section department does not inherit another sections department', () => {
  const course = toCourse({
    id: 3, section_code: '103', department: null,
    course: { department: '식품공학전공' },
  });

  assert.equal(course.dept, '');
});
