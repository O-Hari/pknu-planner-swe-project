
import { useMemo } from 'react';
import { getTimetableRange, blockPosition, PIXELS_PER_HOUR } from '../utils/time';
import { lectureColor } from '../utils/colors';

const blocksForDay = (courses, day) =>
  courses.flatMap(course =>
    (course.slots || [])
      .filter(slot => slot.day === day)
      .map(slot => ({ course, slot }))
  );

export default function Timetable({
  courses,
  preview,
  readOnly = false,
  onOpenSyllabus,
  onRemove,
}) {

  const range = useMemo(
  () => getTimetableRange(courses),
  [courses]
);

  const { startHour, endHour, days } = range;

  const hourCount = endHour - startHour;
  // 한 시간 60px 고정: 기본 9~18시, 그 밖의 강의가 있으면 그만큼 늘어난다
  const timetableHeight = hourCount * PIXELS_PER_HOUR;

  const HOURS = Array.from(
    { length: hourCount },
    (_, i) => startHour + i
  );

  const columnStyle = {
    gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
  };

  return (
    <div className="tt">

      {/* 요일 제목 */}
      <div className="tt-head">
        <div className="tt-gutter" />

        <div className="tt-days" style={columnStyle}>
          {days.map(day => (
            <div key={day}>{day}</div>
          ))}
        </div>
      </div>

      {/* 시간표 본문 */}
      <div className="tt-body">

        {/* 왼쪽 시간 표시 */}
        <div className="tt-hours" style={{ height: timetableHeight }}>
          {HOURS.map(hour => (
            <div key={hour}>
              {hour}
            </div>
          ))}
        </div>

        {/* 요일별 강의 영역 */}
        <div className="tt-days tt-cols" style={{ ...columnStyle, height: timetableHeight }}>
          {days.map((day, dayIndex) => (
            <div className="tt-col" key={day}>

              {/* 등록된 강의 */}
              {blocksForDay(courses, dayIndex).map(({ course, slot }) => {
                const pos = blockPosition(
                  slot.start,
                  slot.end,
                  startHour,
                  endHour
                );

                if (!pos) return null;

                const color = lectureColor(course.id);

                return (
                  <div
                    key={`${course.id}-${slot.day}-${slot.start}`}
                    className="block"
                    style={{
                      ...pos,
                      background: color.bg,
                      color: color.fg,
                    }}
                  >
                    {onOpenSyllabus ? (
                      <button className="block-main" title={course.title} onClick={() => onOpenSyllabus(course)}>
                        <span className="block-title">{course.title}</span>
                        <span className="block-room">{course.room}</span>
                      </button>
                    ) : (
                      <div className="block-main" title={course.title}>
                        <span className="block-title">{course.title}</span>
                        <span className="block-room">{course.room}</span>
                      </div>
                    )}

                    {!readOnly && (
                      <button
                        className="block-del"
                        aria-label={`${course.title} 삭제`}
                        onClick={() => onRemove(course.id)}
                        disabled={!onRemove}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}

              {/* 등록 전 미리보기 */}
              {preview &&
                blocksForDay([preview], dayIndex).map(({ course, slot }) => {
                  const pos = blockPosition(
                    slot.start,
                    slot.end,
                    startHour,
                    endHour
                  );

                  if (!pos) return null;

                  return (
                    <div
                      key={`preview-${course.id}-${slot.start}`}
                      className="block ghost"
                      style={pos}
                    >
                      <span className="block-title">
                        {course.title}
                      </span>

                      <span className="block-room">
                        {course.room}
                      </span>
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
