
import { useMemo, useState } from 'react';
import { getTimetableRange, blockPosition, START_HOUR, END_HOUR } from '../utils/time';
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
  const [mountedHours, setMountedHours] = useState({ start: startHour, end: endHour });
  const firstMountedHour = Math.min(mountedHours.start, startHour);
  const lastMountedHour = Math.max(mountedHours.end, endHour);
  // 시간 범위를 줄여도 기존 행이 바로 사라지지 않고 경계 밖으로 움직이게 한다.
  if (firstMountedHour !== mountedHours.start || lastMountedHour !== mountedHours.end) {
    setMountedHours({ start: firstMountedHour, end: lastMountedHour });
  }

  const hours = Array.from(
    { length: lastMountedHour - firstMountedHour },
    (_, i) => firstMountedHour + i
  );

  const columnStyle = {
    gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
  };

  return (
    <div className="tt" style={{
      '--tt-hour-count': hourCount,
      '--tt-base-hour-count': END_HOUR - START_HOUR,
    }}>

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
      <div className="tt-body" style={{ '--tt-grid-start': startHour, '--tt-grid-hours': hourCount }}>

        {/* 왼쪽 시간 표시 */}
        <div className="tt-hours">
          {hours.map(hour => (
            <div
              key={hour}
              className="tt-hour-row"
              aria-hidden={hour < startHour || hour >= endHour}
              style={{ '--tt-item-hour': hour }}
            >
              <span className="tt-hour-label">{hour}</span>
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
