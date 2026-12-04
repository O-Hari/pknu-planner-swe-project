import { useState, useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import './Calendar.css';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import koreanLocale from '@fullcalendar/core/locales/ko';

import { apiFetch } from '../api/client';

// 화면 표시 형식만 바꾼다 (월간: 날짜 숫자만, 주간: "날짜 요일")
const CALENDAR_VIEWS = {
  dayGridMonth: {
    dayCellContent: ({ date }) => String(date.getDate()),
  },
  timeGridWeek: {
    dayHeaderFormat: { weekday: 'short' },
    // 왼쪽 시간 축을 24시간제(00:00 ~ 23:00)로 표시
    slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    dayHeaderContent: ({ date, text }) => (
      <>
        <span className="calendar-week-date">{date.getDate()}</span> {text}
      </>
    ),
  },
};

// 시간표에서 오는 강의 일정 색: 연한 파스텔 블루 배경 + 진한 남색 글씨
const LECTURE_COLOR = '#dfe7fd';        // 일정 블록 배경
const LECTURE_BORDER_COLOR = '#9db4f5'; // 테두리 · 옆 목록 왼쪽 줄 · 월간 점
const LECTURE_TEXT_COLOR = '#1e3a8a';   // 글씨

// 캘린더 안 일정 시각도 24시간제로 표시 (예: 09:00, 15:30)
const EVENT_TIME_FORMAT = { hour: '2-digit', minute: '2-digit', hour12: false };

const DESKTOP_MEDIA_QUERY = '(min-width: 901px)';

function subscribeDesktopLayout(onChange) {
  const media = window.matchMedia(DESKTOP_MEDIA_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function isDesktopLayout() {
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

// 날짜에 일수 더하기
function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// ISO 날짜를 한국 날짜 및 시간으로 변환
function toKoreanDateTime(isoString) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date(isoString));

  const values = Object.fromEntries(
    parts.map(part => [part.type, part.value])
  );

  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`
  };
}

function toApiEvent(body) {
  const isAllDay = body.allDay;

  const startsAt = isAllDay
    ? `${body.start_date}T00:00:00+09:00`
    : `${body.start_date}T${body.start_time}:00+09:00`;

  const endsAt = isAllDay
    ? `${addDays(body.end_date, 1)}T00:00:00+09:00`
    : `${body.end_date}T${body.end_time}:00+09:00`;

  return {
    title: body.title,
    description: body.description || null,
    starts_at: startsAt,
    ends_at: endsAt,
    location: body.location || null,
    color: body.color
  };
}

// Supabase 개인 일정 -> FullCalendar 이벤트
function convertPersonalEvents(events) {
  return events.map(event => {
    const start = toKoreanDateTime(event.starts_at);
    const end = toKoreanDateTime(event.ends_at);

    const allDay =
      start.time === '00:00' &&
      end.time === '00:00';

    const endDate = allDay
      ? addDays(end.date, -1)
      : end.date;

    return {
      id: `personal-${event.id}`,
      title: event.title,

      start: allDay
        ? start.date
        : `${start.date}T${start.time}:00`,

      end: allDay
        ? end.date
        : `${end.date}T${end.time}:00`,

      allDay,
      backgroundColor: event.color || '#2563eb',
      borderColor: event.color || '#2563eb',

      extendedProps: {
        type: 'personal',
        originalId: event.id,
        startDate: start.date,
        endDate,
        startTime: allDay ? '' : start.time,
        endTime: allDay ? '' : end.time,
        location: event.location || '',
        description: event.description || '',
        eventColor: event.color || '#2563eb'
      }
    };
  });
}


const PERIOD_TIMES = {
  1: { start: '09:00', end: '09:50' },
  2: { start: '10:00', end: '10:50' },
  3: { start: '11:00', end: '11:50' },
  4: { start: '12:00', end: '12:50' },
  5: { start: '13:00', end: '13:50' },
  6: { start: '14:00', end: '14:50' },
  7: { start: '15:00', end: '15:50' },
  8: { start: '16:00', end: '16:50' },
  9: { start: '17:00', end: '17:50' },
  10: { start: '18:00', end: '18:50' },
  11: { start: '19:00', end: '19:50' },
  12: { start: '20:00', end: '20:50' }
};

// 강의 시간 변환
function getLectureTime(meeting) {
  if (meeting.starts_at && meeting.ends_at) {
    return {
      start: meeting.starts_at.slice(0, 5),
      end: meeting.ends_at.slice(0, 5)
    };
  }

  return PERIOD_TIMES[meeting.period] || null;
}

// FastAPI 강의 데이터 -> FullCalendar 이벤트
function convertLectureEvents(data) {
  if (!data.timetable || !Array.isArray(data.classes)) {
    return [];
  }

  const sectionMap = new Map(
    (data.timetable.sections || []).map(item => [
      String(item.course_section_id),
      item.section
    ])
  );

  const groups = new Map();

  for (const occurrence of data.classes) {
    const section = sectionMap.get(
      String(occurrence.section_id)
    );

    if (!section) continue;

    const meeting = (section.meetings || []).find(
      m => String(m.id) === String(occurrence.meeting_id)
    );

    if (!meeting) continue;

    const time = getLectureTime(meeting);
    if (!time) continue;

    const date = occurrence.date;
    const location =
      meeting.room || section.room_summary || '';

    const key =
      `${date}-${occurrence.section_id}-${location}`;

    if (!groups.has(key)) {
      groups.set(key, {
        date,
        sectionId: occurrence.section_id,
        section,
        location,
        meetings: []
      });
    }

    groups.get(key).meetings.push({
      ...time,
      period:
        meeting.period == null
        ? null
        : Number(meeting.period),
      meetingId: meeting.id
    });
  }

  const events = [];

  for (const group of groups.values()) {
    const meetings = group.meetings.sort(
      (a, b) => a.start.localeCompare(b.start)
    );

    // 연속된 교시를 하나의 강의 블록으로 묶기
    const blocks = [];

    for (const meeting of meetings) {
      const previous = blocks[blocks.length - 1];

    if (
    previous &&
    Number.isInteger(meeting.period) &&
    Number.isInteger(previous.lastPeriod) &&
    meeting.period === previous.lastPeriod + 1
    ) {
        previous.end = meeting.end;
        previous.lastPeriod = meeting.period;
      } else {
        blocks.push({
          start: meeting.start,
          end: meeting.end,
          firstPeriod: meeting.period,
          lastPeriod: meeting.period,
          meetingId: meeting.meetingId
        });
      }
    }

    for (const block of blocks) {
      events.push({
        id: `lecture-${group.sectionId}-${group.date}-${block.meetingId}`,
        title: group.section.course?.course_name || '강의',
        start: `${group.date}T${block.start}:00`,
        end: `${group.date}T${block.end}:00`,
        allDay: false,
        backgroundColor: LECTURE_COLOR,
        borderColor: LECTURE_BORDER_COLOR,
        textColor: LECTURE_TEXT_COLOR,

        extendedProps: {
          type: 'lecture',
          sectionId: group.sectionId,
          startDate: group.date,
          endDate: group.date,
          startTime: block.start,
          endTime: block.end,
          location: group.location,
          description:
            `담당 교수: ${group.section.instructor_name || '미정'}`,
          eventColor: LECTURE_BORDER_COLOR
        }
      });
    }
  }

  return events;
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

// FullCalendar 이벤트를 일정 목록용 데이터로 변환
function toCalendarListEvent(event) {
  const props = event.extendedProps;

  return {
    id: event.id,
    title: event.title,
    type: props.type,

    startDate:
      props.startDate || getLocalDateString(event.start),

    endDate:
      props.endDate || getLocalDateString(event.start),

    startTime: props.startTime || '',
    endTime: props.endTime || '',
    location: props.location || '',
    description: props.description || '',
    color: props.eventColor || '#2563eb',
    originalId: props.originalId ?? null
  };
}


export default function Calendar({ user, timetableId, timetableRevision, onRequestLogin }) {


    const [createOpen, setCreateOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    // 수정 중인 개인 일정 ID (null이면 새 일정 등록)
    const [editingId, setEditingId] = useState(null);

    // 일정 삭제 상태 및 오류
    const [deleting, setDeleting] = useState(false);
    const [detailError, setDetailError] = useState('');

    const [eventForm, setEventForm] = useState({
    title: '',
    start_date: '',
    end_date: '',
    allDay: false,
    start_time: '08:00',
    end_time: '09:00',
    location: '',
    color: '#2563eb',
    description: ''
    });

    // 입력값 변경
    function updateEventForm(name, value) {
    setEventForm(prev => ({
        ...prev,
        [name]: value
    }));
    }

    // 등록창 열기
    function openCreate() {
        // 새로운 일정 등록 모드
        setEditingId(null);

        setEventForm({
            title: '',
            start_date: selectedDate,
            end_date: selectedDate,
            allDay: false,
            start_time: '08:00',
            end_time: '09:00',
            location: '',
            color: '#2563eb',
            description: ''
        });

        setFormError('');
        setCreateOpen(true);
    }

    function openEdit(event) {
    // 강의 일정은 수정할 수 없음
    if (
        event.type !== 'personal' ||
        event.originalId == null
    ) {
        return;
    }

    // 수정할 개인 일정 ID 저장
    setEditingId(event.originalId);

    // 기존 일정 정보를 수정 폼에 입력
    setEventForm({
        title: event.title,
        start_date: event.startDate,
        end_date: event.endDate,
        allDay: !event.startTime && !event.endTime,
        start_time: event.startTime || '08:00',
        end_time: event.endTime || '09:00',
        location: event.location || '',
        color: event.color || '#2563eb',
        description: event.description || ''
    });

    setFormError('');
    setDetailError('');

    // 상세 정보창 닫고 수정창 열기
    setSelectedEvent(null);
    setCreateOpen(true);
    }


    // FullCalendar 컴포넌트에 접근하기 위한 참조
    const calendarRef = useRef(null);
    const [calendarView, setCalendarView] = useState('dayGridMonth');
    const desktopLayout = useSyncExternalStore(subscribeDesktopLayout, isDesktopLayout);
    const [loadError, setLoadError] = useState(null);
    const lastRevision = useRef(timetableRevision);

    useEffect(() => {
      if (lastRevision.current === timetableRevision) return;
      lastRevision.current = timetableRevision;
      calendarRef.current?.getApi().refetchEvents();
    }, [timetableRevision]);

  // 처음 접속하면 오늘 날짜를 선택
  const [initialDate] = useState(() => toKoreanDateTime(new Date()).date);
  const [selectedDate, setSelectedDate] = useState(initialDate);

  // 캘린더에 표시된 전체 일정
  const [calendarEvents, setCalendarEvents] = useState([]);

  // 상세 보기 중인 일정 (없으면 null)
  const [selectedEvent, setSelectedEvent] = useState(null);

  // 개인 일정 + 강의 일정 조회
  const loadEvents = useCallback(async (
    fetchInfo,
    successCallback,
    failureCallback
  ) => {
    if (!user) {
      successCallback([]);
      return;
    }

    try {
      const startDate = fetchInfo.startStr.slice(0, 10);
      const endDate = fetchInfo.endStr.slice(0, 10);

      const params = {
        start_date: startDate,
        end_date: endDate,
        timetable_id: timetableId,
      };
      setLoadError(null);

      const result = await apiFetch('/calendar', {
        auth: true,
        params
      });

      const personalEvents = convertPersonalEvents(
        result.personal_events || []
      );

      const lectureEvents = convertLectureEvents(result);

      successCallback([
        ...personalEvents,
        ...lectureEvents
      ]);

    } catch (error) {
      setLoadError(error.message);
      failureCallback(error);
    }
  }, [user, timetableId, setLoadError]);

  // FullCalendar 이벤트 목록이 변경될 때 실행
    const handleEventsSet = useCallback((events) => {

    // 오른쪽 날짜별 일정 목록 갱신
    setCalendarEvents(
        events.map(toCalendarListEvent)
    );

    // FullCalendar API 가져오기
    const calendarApi = calendarRef.current?.getApi();

    if (!calendarApi) return;

    // 주간 캘린더가 아니라면 자동 스크롤하지 않음
    if (calendarApi.view.type !== 'timeGridWeek') {
        return;
    }

    // 현재 화면에 표시된 주의 시작일과 종료일
    const viewStart = calendarApi.view.activeStart;
    const viewEnd = calendarApi.view.activeEnd;

    // 현재 주에 해당하는 시간 지정 일정만 선택
    const timedEvents = events.filter(event =>
        !event.allDay &&
        event.start &&
        event.start < viewEnd &&
        (event.end || event.start) > viewStart
    );

    // 일정이 없다면 자동 스크롤하지 않음
    if (timedEvents.length === 0) {
        return;
    }

    // 일정 시작 시간을 분 단위로 변환
    const getStartMinutes = event => {
        const date = event.start;

        return date.getHours() * 60 +
            date.getMinutes();
    };

    // 개인 일정과 강의 일정 중 가장 이른 시작 시간
    const earliestMinutes = Math.min(
        ...timedEvents.map(getStartMinutes)
    );

    // 가장 이른 일정보다 30분 앞선 시각
    const scrollMinutes = Math.max(
        0,
        earliestMinutes - 30
    );

    const scrollTime = {
        hours: Math.floor(scrollMinutes / 60),
        minutes: scrollMinutes % 60
    };

    // 달력 렌더링 완료 후 자동 스크롤
    requestAnimationFrame(() => {
        const api = calendarRef.current?.getApi();

        if (api?.view.type !== 'timeGridWeek') {
        return;
        }

        api.scrollToTime(scrollTime);
    });

    }, [setCalendarEvents]);

  function handleDatesSet(info) {
    setCalendarView(info.view.type);
    const start = getLocalDateString(info.view.currentStart);
    const end = getLocalDateString(info.view.currentEnd);
    setSelectedDate((selected) => {
      if (selected >= start && selected < end) return selected;
      const today = toKoreanDateTime(new Date()).date;
      return today >= start && today < end ? today : start;
    });
  }

  // 선택한 날짜에 해당하는 일정만 추출
  const selectedDateEvents = useMemo(() => {
    return calendarEvents
      .filter(event =>
        event.startDate <= selectedDate &&
        selectedDate <= event.endDate
      )
      .sort((a, b) => {
        const timeCompare =
          a.startTime.localeCompare(b.startTime);

        return timeCompare ||
          a.title.localeCompare(b.title, 'ko');
      });
  }, [calendarEvents, selectedDate]);

  // 날짜 클릭
  function handleDateClick(info) {
    // 클릭한 날짜를 선택
    setSelectedDate(info.dateStr.slice(0, 10));  
  }

  // 일정 클릭
    function handleEventClick(info) {
    info.jsEvent.preventDefault();

    setDetailError('');

    setSelectedEvent(
        toCalendarListEvent(info.event)
    );
    }


    async function handleSaveEvent(event) {
        event.preventDefault();
        setFormError('');

        if (!user) {
            setFormError('로그인이 필요합니다.');
            return;
        }

        const body = {
            ...eventForm,
            title: eventForm.title.trim()
        };

        // 제목 검사
        if (!body.title) {
            setFormError('제목을 입력하세요.');
            return;
        }

        // 날짜 검사
        if (
            !body.start_date ||
            !body.end_date ||
            body.end_date < body.start_date
        ) {
            setFormError('시작 날짜와 종료 날짜를 확인하세요.');
            return;
        }

        // 시간 검사
        if (!body.allDay) {
            if (!body.start_time || !body.end_time) {
            setFormError('시작·종료 시간을 입력하세요.');
            return;
            }

            if (
            `${body.end_date}T${body.end_time}` <=
            `${body.start_date}T${body.start_time}`
            ) {
            setFormError(
                '종료 날짜·시간은 시작 날짜·시간보다 늦어야 합니다.'
            );
            return;
            }
        }

        setSaving(true);

        try {
            const apiBody = toApiEvent(body);

            if (editingId !== null) {
            // 기존 개인 일정 수정
            await apiFetch(`/events/${editingId}`, {
                method: 'PUT',
                auth: true,
                body: JSON.stringify(apiBody)
            });

            } else {
            // 새로운 개인 일정 등록
            await apiFetch('/events', {
                method: 'POST',
                auth: true,
                body: JSON.stringify(apiBody)
            });
            }

            // 저장 성공 후 창 닫기
            setCreateOpen(false);
            setEditingId(null);

            // 캘린더 및 오른쪽 일정 목록 갱신
            calendarRef.current?.getApi().refetchEvents();

        } catch (error) {
            console.error('개인 일정 저장 실패:', error);
            setFormError(error.message);

        } finally {
            setSaving(false);
        }
    }

    async function handleDeleteEvent() {
    if (
        !selectedEvent ||
        selectedEvent.type !== 'personal' ||
        selectedEvent.originalId == null ||
        deleting
    ) {
        return;
    }

    // 삭제 여부 확인
    const confirmed = window.confirm(
        '이 일정을 삭제하시겠습니까?'
    );

    if (!confirmed) return;

    setDeleting(true);
    setDetailError('');

    try {
        await apiFetch(
        `/events/${selectedEvent.originalId}`,
        {
            method: 'DELETE',
            auth: true
        }
        );

        // 삭제 성공 후 상세 정보창 닫기
        setSelectedEvent(null);

        // 캘린더와 오른쪽 일정 목록 갱신
        calendarRef.current?.getApi().refetchEvents();

    } catch (error) {
        console.error('개인 일정 삭제 실패:', error);
        setDetailError(error.message);

    } finally {
        setDeleting(false);
    }
    }


  // 선택 날짜를 한국어로 표시
  const [year, month, day] = selectedDate.split('-');

  return (
    <main className="calendar-page">
        {/* 로그인 전: 제목 아래 줄에 로그인 안내 / 로그인 후: 제목이 그 줄로 내려와 일정 등록 버튼과 한 줄 */}
        {!user && (
        <div className="calendar-page-header">
            <div>
                <h1>캘린더</h1>
            </div>
        </div>
        )}

      {/* 로그인 안내(또는 제목)와 일정 등록 버튼: 캘린더 바로 위 한 줄 */}
      <div className="calendar-action-row">
        {!user && (
          <p className="calendar-login">
            일정을 확인하려면 로그인해 주세요.
            {onRequestLogin && (
              <button className="btn btn-outline btn-sm" onClick={onRequestLogin}>로그인</button>
            )}
          </p>
        )}
        {user && <h1 className="calendar-row-title">캘린더</h1>}

        <button
            type="button"
            className="calendar-add-button"
            onClick={openCreate}
            disabled={!user}
        >
            + 일정 등록
        </button>
      </div>
      {loadError && (
        <p className="calendar-login form-error" role="alert">
          일정 조회 실패: {loadError}
          <button className="btn btn-outline btn-sm"
            onClick={() => calendarRef.current?.getApi().refetchEvents()}>다시 시도</button>
        </p>
      )}

      {/* 캘린더와 일정 목록을 좌우로 배치 */}
      <div className="calendar-dashboard">

        {/* 왼쪽: 월간·주간 캘린더 */}
        <section className="calendar-main-panel">
          <FullCalendar
            ref={calendarRef}
            plugins={[
              dayGridPlugin,
              timeGridPlugin,
              interactionPlugin
            ]}
            initialView="dayGridMonth"
            initialDate={initialDate}
            locale={koreanLocale}
            views={CALENDAR_VIEWS}
            eventTimeFormat={EVENT_TIME_FORMAT}
            firstDay={0}
            headerToolbar={{
              left: 'prev,next today',
              center: 'title',
              right: 'dayGridMonth,timeGridWeek'
            }}
            events={loadEvents}
            eventsSet={handleEventsSet}
            dateClick={handleDateClick}
            eventClick={handleEventClick}
            dayCellClassNames={info =>
              getLocalDateString(info.date) === selectedDate
                ? ['calendar-selected-day']
                : []
            }
            height={desktopLayout ? '100%' : calendarView === 'timeGridWeek' ? '40.625rem' : 'auto'}
            expandRows={desktopLayout}
            datesSet={handleDatesSet}
          />
        </section>

        {/* 오른쪽: 선택한 날짜의 일정 */}
        <aside className="calendar-side-panel">

          <div className="calendar-side-header">
            <h2>
              {Number(month)}월 {Number(day)}일 일정
            </h2>

            <p>
              {year}년 · {selectedDateEvents.length}개 일정
            </p>

            {selectedDate === toKoreanDateTime(new Date()).date && (
              <span className="calendar-today-label">
                오늘
              </span>
            )}
          </div>

          <div className="calendar-side-event-list">
            {selectedDateEvents.length === 0 ? (
              <p className="calendar-empty-message">
                등록된 일정이 없습니다.
              </p>
            ) : (
              selectedDateEvents.map(event => (
                <button
                  key={event.id}
                  type="button"
                  className="calendar-side-event"
                  style={{
                    borderLeftColor: event.color
                  }}
                  onClick={() => {
                    setDetailError('');
                    setSelectedEvent(event);
                    }}
                >
                  <span className="calendar-event-time">
                    {event.startTime || '종일'}
                  </span>

                  <strong>{event.title}</strong>

                  <span className="calendar-event-type">
                    {event.type === 'lecture'
                      ? '강의 일정'
                      : '개인 일정'}
                  </span>
                </button>
              ))
            )}
          </div>

        </aside>
      </div>

      {/* 선택한 일정의 상세 정보 */}

        {selectedEvent && (
            <div
                className="calendar-modal-backdrop"
                onClick={() => {
                if (!deleting) {
                    setSelectedEvent(null);
                    setDetailError('');
                }
                }}
            >
            <section
            className="calendar-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-detail-title"
            onClick={(e) => e.stopPropagation()}
            >
            <h2 id="calendar-detail-title">
              {selectedEvent.title}
            </h2>

            <div className="calendar-detail-content">
              <p>
                <strong>구분</strong>
                {selectedEvent.type === 'lecture'
                  ? '강의 일정'
                  : '개인 일정'}
              </p>

              <p>
                <strong>시작 날짜</strong>
                {selectedEvent.startDate}
              </p>

              <p>
                <strong>종료 날짜</strong>
                {selectedEvent.endDate}
              </p>

              <p>
                <strong>시간</strong>
                {selectedEvent.startTime
                  ? `${selectedEvent.startTime} ~ ${selectedEvent.endTime}`
                  : '종일'}
              </p>

              <p>
                <strong>장소</strong>
                {selectedEvent.location || '장소 없음'}
              </p>

              <p className="calendar-detail-description">
                <strong>내용</strong>
                <span>
                  {selectedEvent.description || '내용 없음'}
                </span>
              </p>
            </div>


            {detailError && (
            <p className="calendar-form-error" role="alert">
                {detailError}
            </p>
            )}

            <div className="calendar-detail-actions">

            {/* 개인 일정에서만 수정·삭제 가능 */}
            {selectedEvent.type === 'personal' && (
                <>
                <button
                    type="button"
                    className="calendar-delete-button"
                    onClick={handleDeleteEvent}
                    disabled={deleting}
                >
                    {deleting ? '삭제 중...' : '삭제'}
                </button>

                <button
                    type="button"
                    className="calendar-edit-button"
                    onClick={() => openEdit(selectedEvent)}
                    disabled={deleting}
                >
                    수정
                </button>
                </>
            )}

            <button
                type="button"
                className="calendar-close-button"
                onClick={() => {
                    if (!deleting) {
                        setSelectedEvent(null);
                        setDetailError('');
                    }
                }}
                disabled={deleting}
            >
                닫기
            </button>

            </div>

          </section>
        </div>
      )}
        
        {createOpen && (
        <div
            className="calendar-modal-backdrop"
            onClick={() => {
            if (!saving) {
                setCreateOpen(false);
            }
            }}
        >
            <section
            className="calendar-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-form-title"
            onClick={(e) => e.stopPropagation()}
            >
            <h2 id="calendar-form-title">
                {editingId !== null ? '일정 수정' : '새 일정 등록'}
            </h2>


            <form
                onSubmit={handleSaveEvent}
                className="calendar-event-form"
            >

                <label>
                제목
                <input
                    type="text"
                    maxLength={100}
                    required
                    value={eventForm.title}
                    onChange={e =>
                    updateEventForm('title', e.target.value)
                    }
                />
                </label>

                <label className="calendar-all-day">
                <input
                    type="checkbox"
                    checked={eventForm.allDay}
                    onChange={e =>
                    updateEventForm('allDay', e.target.checked)
                    }
                />
                하루 종일
                </label>

                <div className="calendar-form-row">
                <label>
                    시작 날짜
                    <input
                    type="date"
                    required
                    value={eventForm.start_date}
                    onChange={e => {
                        const date = e.target.value;
                        setEventForm(prev => ({
                        ...prev,
                        start_date: date,
                        end_date: date
                        }));
                    }}
                    />
                </label>

                <label>
                    종료 날짜
                    <input
                    type="date"
                    required
                    value={eventForm.end_date}
                    onChange={e =>
                        updateEventForm('end_date', e.target.value)
                    }
                    />
                </label>
                </div>

                {!eventForm.allDay && (
                <div className="calendar-form-row">
                    <label>
                    시작 시간
                    <input
                        type="time"
                        required
                        value={eventForm.start_time}
                        onChange={e =>
                        updateEventForm('start_time', e.target.value)
                        }
                    />
                    </label>

                    <label>
                    종료 시간
                    <input
                        type="time"
                        required
                        value={eventForm.end_time}
                        onChange={e =>
                        updateEventForm('end_time', e.target.value)
                        }
                    />
                    </label>
                </div>
                )}

                <label>
                장소 (선택)
                <input
                    type="text"
                    maxLength={200}
                    value={eventForm.location}
                    onChange={e =>
                    updateEventForm('location', e.target.value)
                    }
                />
                </label>

                <label>
                색상
                <input
                    type="color"
                    value={eventForm.color}
                    onChange={e =>
                    updateEventForm('color', e.target.value)
                    }
                />
                </label>

                <label>
                내용
                <textarea
                    rows={4}
                    maxLength={2000}
                    value={eventForm.description}
                    onChange={e =>
                    updateEventForm('description', e.target.value)
                    }
                />
                </label>

                {formError && (
                <p className="calendar-form-error">
                    {formError}
                </p>
                )}

                <div className="calendar-detail-actions">
                <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    disabled={saving}
                >
                    취소
                </button>

                <button type="submit" disabled={saving}>
                    {saving
                        ? '저장 중...'
                        : editingId !== null
                        ? '수정 완료'
                        : '저장'}
                </button>
                </div>

            </form>
            </section>
        </div>
        )}

    </main>
  );
}

