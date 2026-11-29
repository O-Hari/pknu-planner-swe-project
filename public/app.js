const dialog = document.getElementById('eventDialog');
const form = document.getElementById('eventForm');
const titleInput = document.getElementById('eventTitle');
const startInput = document.getElementById('startDate');
const endInput = document.getElementById('endDate');
const startTimeInput = document.getElementById('startTime');
const endTimeInput = document.getElementById('endTime');
const allDayInput = document.getElementById('allDay');
const timeSection = document.getElementById('timeSection');
const locationInput = document.getElementById('eventLocation');
const colorInput = document.getElementById('eventColor');
const descriptionInput = document.getElementById('eventDescription');
const deleteBtn = document.getElementById('deleteBtn');
const formError = document.getElementById('formError');

const dateDialog = document.getElementById('dateDialog');
const dateDialogTitle = document.getElementById('dateDialogTitle');
const dateEventList = document.getElementById('dateEventList');
const detailDialog = document.getElementById('detailDialog');
const detailError = document.getElementById('detailError');

let editingId = null;
let selectedDate = null;
let selectedEvent = null;


const serverOverlay = document.getElementById('serverOverlay');
const serverSpinner = document.getElementById('serverSpinner');
const serverStatusTitle = document.getElementById('serverStatusTitle');
const serverStatusMessage = document.getElementById('serverStatusMessage');
const serverRetryBtn = document.getElementById('serverRetryBtn');

// 서버 연결 상태에 따라 로딩창 표시
function setServerStatus(state) {
  if (state === 'idle') {
    serverOverlay.hidden = true;
    return;
  }

  serverOverlay.hidden = false;

  if (state === 'loading') {
    serverSpinner.hidden = false;
    serverRetryBtn.hidden = true;

    serverStatusTitle.textContent =
      '서버에 연결하고 있습니다...';

    serverStatusMessage.textContent =
      '서비스 이용을 위한 준비 중입니다. 잠시만 기다려 주세요.';

  } else if (state === 'error') {
    serverSpinner.hidden = true;
    serverRetryBtn.hidden = false;

    serverStatusTitle.textContent =
      '서버에 연결하지 못했습니다.';

    serverStatusMessage.textContent =
      '잠시 후 다시 시도해 주세요.';
  }
}

// 브라우저에서 FastAPI 상태 확인 요청을 보내 자동 기동 유도
const FASTAPI_HEALTH_URL =
  'https://pknu-planner-swe-project-api.onrender.com/health';

let fastAPIReadyPromise = null;

// 브라우저에서 FastAPI 기동 요청
async function wakeUpFastAPI() {
  if (fastAPIReadyPromise) {
    return fastAPIReadyPromise;
  }

  fastAPIReadyPromise = (async () => {
    const deadline = Date.now() + 120000;

    while (Date.now() < deadline) {
      try {
        // CORS 응답을 읽지 않는 방식으로 기동 요청
        // 성공 여부는 이 요청만으로 확인하지 않음
        await fetch(FASTAPI_HEALTH_URL, {
          mode: 'no-cors',
          cache: 'no-store',
          signal: AbortSignal.timeout(15000)
        });

        // 기존 Express 프록시를 통해 FastAPI 준비 상태 확인
        const { data } = await window.teamSupabase.auth.getSession();

        if (!data.session) {
          throw new Error('로그인이 필요합니다.');
        }

        const response = await fetch('/api/team/timetables', {
          headers: {
            Authorization: `Bearer ${data.session.access_token}`
          }
        });

        if (response.ok) {
          return;
        }

      } catch (error) {
        console.warn('FastAPI 기동 확인 중:', error.message);
      }

      await new Promise(resolve =>
        setTimeout(resolve, 5000)
      );
    }

    throw new Error(
      'FastAPI 서버 준비 시간이 초과되었습니다.'
    );
  })();

  try {
    await fastAPIReadyPromise;
  } catch (error) {
    // 실패했다면 다음에 다시 시도할 수 있도록 초기화
    fastAPIReadyPromise = null;
    throw error;
  }
}

// 팀 FastAPI 호출
async function fetchTeamAPI(path, method = 'GET', body) {
  // Supabase 로그인 세션 가져오기
  const { data, error } =
    await window.teamSupabase.auth.getSession();

  if (error || !data.session) {
    throw new Error('로그인이 필요합니다.');
  }

  const options = {
    method,
    headers: {
      Authorization: `Bearer ${data.session.access_token}`
    }
  };

  // POST, PUT 등 요청에 JSON 데이터 포함
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const response = await fetch(`/api/team/${path}`, options);

  if (!response.ok) {
    let message = `API 요청 실패 (${response.status})`;

    try {
      const result = await response.json();

      if (typeof result.detail === 'string') {
        message += `: ${result.detail}`;
      } else if (typeof result.error === 'string') {
        message += `: ${result.error}`;
      }
    } catch {
      // JSON이 아닌 오류 응답 처리
    }

    throw new Error(message);
  }

  // 삭제 API는 204 No Content 반환
  if (response.status === 204) {
    return null;
  }

  return response.json();
}


// 날짜에 일수 더하기
function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// 일정 등록·수정 폼 → FastAPI 형식
function toApiEvent(body) {
  const isAllDay = !body.start_time && !body.end_time;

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

// Supabase ISO 날짜 → 한국 날짜·시간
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

// Supabase 개인 일정 → FullCalendar 이벤트
function convertPersonalEvents(events) {
  return events.map(event => {
    const start = toKoreanDateTime(event.starts_at);
    const end = toKoreanDateTime(event.ends_at);

    // 현재 API에는 all_day 필드가 없으므로
    // 자정~자정 일정을 종일 일정으로 간주
    const allDay =
      start.time === '00:00' &&
      end.time === '00:00';

    // 종일 일정의 종료일은 사용자에게 포함된 날짜로 표시
    const endDate = allDay
      ? addDays(end.date, -1)
      : end.date;

    return {
      id: `personal-${event.id}`,
      title: event.title,

      start: allDay
        ? start.date
        : `${start.date}T${start.time}:00`,

      // FullCalendar의 종료일은 미포함
      end: allDay
        ? end.date
        : `${end.date}T${end.time}:00`,

      allDay,
      backgroundColor: event.color,
      borderColor: event.color,

      extendedProps: {
        type: 'personal',
        originalId: event.id,
        startDate: start.date,
        endDate,
        startTime: allDay ? '' : start.time,
        endTime: allDay ? '' : end.time,
        location: event.location || '',
        description: event.description || '',
        eventColor: event.color
      }
    };
  });
}

// 강의 시간 형식 변환
function formatLectureTime(time) {
  return time ? time.slice(0, 5) : '';
}


/*
 * 교시별 시작·종료 시각
 * 주의: 아래 값은 테스트용 예시!
 * 부경대학교 학부 공식 교시표를 확인한 후 수정해야 함.
 */
const PERIOD_TIMES = {
  1:  { start: '09:00', end: '09:50' },
  2:  { start: '10:00', end: '10:50' },
  3:  { start: '11:00', end: '11:50' },
  4:  { start: '12:00', end: '12:50' },
  5:  { start: '13:00', end: '13:50' },
  6:  { start: '14:00', end: '14:50' },
  7:  { start: '15:00', end: '15:50' },
  8:  { start: '16:00', end: '16:50' },
  9:  { start: '17:00', end: '17:50' },
  10: { start: '18:00', end: '18:50' },
  11: { start: '19:00', end: '19:50' },
  12: { start: '20:00', end: '20:50' }
};

function getLectureTime(meeting) {
  // 실제 시각이 저장되어 있다면 해당 값 우선 사용
  if (meeting.starts_at && meeting.ends_at) {
    return {
      start: formatLectureTime(meeting.starts_at),
      end: formatLectureTime(meeting.ends_at)
    };
  }

  // 실제 시각이 없으면 교시를 변환
  return PERIOD_TIMES[meeting.period] || null;
}


// FastAPI 강의 데이터를 FullCalendar 형식으로 변환
function convertLectureEvents(data) {
  if (!data.timetable || !Array.isArray(data.classes)) {
    return [];
  }

  const sectionMap = new Map(
    data.timetable.sections.map(item => [
      String(item.course_section_id),
      item.section
    ])
  );

  // 날짜, 분반, 강의실을 기준으로 수업 모으기
  const groups = new Map();

  for (const occurrence of data.classes) {
    const section = sectionMap.get(String(occurrence.section_id));
    if (!section) continue;

    const meeting = section.meetings.find(
      m => String(m.id) === String(occurrence.meeting_id)
    );

    if (!meeting) continue;

    const time = getLectureTime(meeting);

    if (!time) {
      console.warn('시간 변환 불가:', meeting);
      continue;
    }

    const date = occurrence.date;
    const location = meeting.room || section.room_summary || '';
    const key = `${date}-${occurrence.section_id}-${location}`;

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
      period: meeting.period,
      meetingId: meeting.id
    });
  }

  const events = [];

  for (const group of groups.values()) {
    const meetings = group.meetings.sort(
      (a, b) => a.start.localeCompare(b.start)
    );

    // 연속된 교시를 한 일정으로 합치기
    const blocks = [];

    for (const meeting of meetings) {
      const previous = blocks[blocks.length - 1];

      if (
        previous &&
        Number.isInteger(previous.lastPeriod) &&
        Number.isInteger(meeting.period) &&
        meeting.period === previous.lastPeriod + 1
      ) {
        previous.end = meeting.end;
        previous.lastPeriod = meeting.period;
        previous.periods.push(meeting.period);
      } else {
        blocks.push({
          start: meeting.start,
          end: meeting.end,
          firstPeriod: meeting.period,
          lastPeriod: meeting.period,
          periods: Number.isInteger(meeting.period)
            ? [meeting.period]
            : [],
          meetingId: meeting.meetingId
        });
      }
    }

    for (const block of blocks) {
      const periodText = block.periods.length
        ? `${block.firstPeriod}~${block.lastPeriod}교시`
        : '';

      events.push({
        id: `lecture-${group.sectionId}-${group.date}-${block.meetingId}`,
        title: group.section.course.course_name,
        start: `${group.date}T${block.start}:00`,
        end: `${group.date}T${block.end}:00`,
        allDay: false,
        backgroundColor: '#10b981',
        borderColor: '#10b981',

        extendedProps: {
          type: 'lecture',
          sectionId: group.sectionId,
          startDate: group.date,
          endDate: group.date,
          startTime: block.start,
          endTime: block.end,
          location: group.location,
          description:
            `담당 교수: ${group.section.instructor_name || '미정'}` +
            (periodText ? `\n수업 교시: ${periodText}` : ''),
          eventColor: '#10b981'
        }
      });
    }
  }

  return events;
}

// 개인 일정과 강의 일정 합치기
async function loadAllCalendarEvents(fetchInfo) {
  const startDate = fetchInfo.startStr.slice(0, 10);
  const endDate = fetchInfo.endStr.slice(0, 10);

  // 로그인 상태 확인
  const { data, error } =
    await window.teamSupabase.auth.getSession();

  if (error) {
    throw error;
  }

  // 로그인하지 않은 경우 캘린더 데이터 표시 안 함
  if (!data.session) {
    setServerStatus('idle');
    return [];
  }

  // 서버 연결 중 로딩창 표시
  setServerStatus('loading');

  // FastAPI 서버 준비 확인
  await wakeUpFastAPI();

  // 대표 시간표 조회
  let timetable = null;

  try {
    const timetables = await fetchTeamAPI('timetables');

    if (Array.isArray(timetables)) {
      timetable =
        timetables.find(t => t.is_primary) || timetables[0] || null;
    }
  } catch (error) {
    console.error('시간표 목록 조회 실패:', error);
    // 개인 일정 조회는 계속 진행
  }

  const params = new URLSearchParams({
    start_date: startDate,
    end_date: endDate
  });

  if (timetable) {
    params.set('timetable_id', String(timetable.id));
  }

  // Supabase 개인 일정 + 선택한 강의 일정 조회
  const result = await fetchTeamAPI(
    `calendar?${params.toString()}`
  );

  const personalEvents = convertPersonalEvents(
    result.personal_events || []
  );

  const lectureEvents = convertLectureEvents(result);

  return [
    ...personalEvents,
    ...lectureEvents
  ];
}

function localDateString(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function openCreate(dateStr = localDateString()) {  // 일정 등록창을 열어서 입력할 준비를 하는 함수
  editingId = null;
  form.reset();
  allDayInput.checked = false;
  startTimeInput.value = '08:00';
  endTimeInput.value = '09:00';
  updateTimeVisibility();
  formError.textContent = '';
  document.getElementById('dialogTitle').textContent = '새 일정 등록';
  startInput.value = dateStr;
  endInput.value = dateStr;
  colorInput.value = '#2563eb';
  deleteBtn.hidden = true;
  dialog.showModal();
  titleInput.focus();
}
function openEdit(event) {
  editingId = event.extendedProps.originalId; // Supabase 개인 일정 ID
  formError.textContent = '';
  document.getElementById('dialogTitle').textContent = '일정 수정';
  titleInput.value = event.title;
  startInput.value = event.startStr.slice(0, 10);
  endInput.value = event.extendedProps.endDate;
  descriptionInput.value = event.extendedProps.description || '';
  startTimeInput.value = event.extendedProps.startTime || '';
  endTimeInput.value = event.extendedProps.endTime || '';

  const startTime = event.extendedProps.startTime || '';
  const endTime = event.extendedProps.endTime || '';
  allDayInput.checked = !startTime && !endTime;
  updateTimeVisibility();

  locationInput.value = event.extendedProps.location || '';
  colorInput.value = event.extendedProps.eventColor || '#2563eb';
  deleteBtn.hidden = false;
  dialog.showModal();
}

// 날짜별 일정 목록창: 해당 날짜를 포함하는 모든 종일 일정 표시
function openDateList(dateStr) {
  selectedDate = dateStr;
  const [year, month, day] = dateStr.split('-');
  dateDialogTitle.textContent = `${year}년 ${Number(month)}월 ${Number(day)}일 일정`;
  dateEventList.replaceChildren();

  // 선택한 날짜를 제목에 표시
  const [, m, d] = dateStr.split('-').map(Number);
  document.getElementById('dateDialogTitle').textContent = `${m}월 ${d}일 일정`;

  const eventsOnDate = calendar.getEvents() // FullCalendar에 현재 불러와져 있는 일정들을 가져오기
    .filter(event => {  // 전체 일정 중 사용자가 클릭한 날짜에 해당하는 일정만 찾아오기
      const start = event.extendedProps.startDate || event.startStr.slice(0, 10);
      // FullCalendar의 endStr은 종료일이 포함되지 않는 날짜
      const end = event.extendedProps.endDate || start;
      return start <= dateStr && dateStr <= end;
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'ko'));

  if (eventsOnDate.length === 0) {
    const empty = document.createElement('p');
    empty.textContent = '등록된 일정이 없습니다.';
    dateEventList.appendChild(empty);
  } else {
    for (const event of eventsOnDate) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'event-list-item';
      const time = event.extendedProps.startTime;
      item.textContent = (time ? `${time}  ` : '') + event.title;
      item.style.borderLeft = `5px solid ${event.extendedProps.eventColor || '#2563eb'}`;
      item.addEventListener('click', () => {
        dateDialog.close();
        openDetail(event);
      });
      dateEventList.appendChild(item);
    }
  }
  dateDialog.showModal();
}

// 조회 전용 상세창: input 대신 일반 텍스트로 표시
function openDetail(event) {
  selectedEvent = event;
  const isLecture = event.extendedProps.type === 'lecture';
  document.getElementById('detailEditBtn').hidden = isLecture;
  document.getElementById('detailDeleteBtn').hidden = isLecture;
  detailError.textContent = '';
  document.getElementById('detailTitle').textContent = event.title;
  document.getElementById('detailStart').textContent = event.startStr.slice(0, 10);
  document.getElementById('detailEnd').textContent = event.extendedProps.endDate || '';
  const startTime = event.extendedProps.startTime || '';
  const endTime = event.extendedProps.endTime || '';
  document.getElementById('detailTime').textContent =
    startTime && endTime ? `${startTime} ~ ${endTime}` : '종일';
  document.getElementById('detailLocation').textContent = event.extendedProps.location || '장소 없음';
  document.getElementById('detailDescription').textContent = event.extendedProps.description || '내용 없음';
  detailDialog.showModal();
}

// 종일 스위치 동작
function updateTimeVisibility() {
  const isAllDay = allDayInput.checked;
  timeSection.hidden = isAllDay;  // 하루 종일이면 시간 입력칸 숨기기
  startTimeInput.disabled = isAllDay; // 하루 종일이면 시간 입력 비활성화
  endTimeInput.disabled = isAllDay;
}
allDayInput.addEventListener('change', updateTimeVisibility);
startInput.addEventListener('change', () => {  // 시작 날짜 변경되면 종료 날짜도 시작 날짜로 변경
  endInput.value = startInput.value;
});

// 달력 표시할 위치 찾아서, 달력 생성하기
const calendar = new FullCalendar.Calendar(document.getElementById('calendar'), {
  initialView: 'dayGridMonth',  // 월간 달력 표시
  locale: 'ko', // 한국어 사용
  firstDay: 0,  // 일요일부터 한 주 시작
  height: 'auto',
  headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek' },
  events: async function(fetchInfo, successCallback, failureCallback) {
    try {
      const events = await loadAllCalendarEvents(fetchInfo);

      // 서버 연결 및 일정 조회 성공
      setServerStatus('idle');
      successCallback(events);

    } catch (error) {
      console.error('일정 조회 오류:', error);

      // 서버 연결 또는 일정 조회 실패
      setServerStatus('error');
      failureCallback(error);
    }
  },
  dateClick: info => openDateList(info.dateStr.slice(0, 10)),  // 날짜를 클릭했을 때 openDateList()를 실행
  eventClick: info => { // 일정 클릭했을 때 openDetail() 실행
    info.jsEvent.preventDefault();
    openDetail(info.event);
  },
  datesSet: info => {
    if (info.view.type === 'timeGridWeek') {
      // 주간 캘린더 높이 고정
      calendar.setOption('height', 650);
    } else {
      // 월간 캘린더 높이 자동 조절
      calendar.setOption('height', 'auto');
    }
  },

  // 개인 일정과 강의 일정을 모두 고려한 자동 스크롤
  eventsSet: events => {
    if (calendar.view.type !== 'timeGridWeek') {
      return;
    }

    const viewStart = calendar.view.activeStart;
    const viewEnd = calendar.view.activeEnd;

    // 현재 주간에 해당하는 시간 지정 일정만 선택
    const timedEvents = events.filter(event =>
      !event.allDay &&
      event.start &&
      event.start < viewEnd &&
      (event.end || event.start) > viewStart
    );

    if (timedEvents.length === 0) {
      return;
    }

    // 날짜는 무시하고 시작 시각(시:분)만 비교
    const getStartMinutes = event => {
      const date = event.start;

      return date.getHours() * 60 + date.getMinutes();
    };

    // 개인 일정과 강의 일정 중
    // 가장 이른 시작 시각 찾기
    const earliestMinutes = Math.min(
      ...timedEvents.map(getStartMinutes)
    );

    // 가장 이른 시각보다 30분 위로 스크롤
    const scrollMinutes = Math.max(
      0,
      earliestMinutes - 30
    );

    requestAnimationFrame(() => {
      if (calendar.view.type !== 'timeGridWeek') {
        return;
      }

      calendar.scrollToTime({
        hours: Math.floor(scrollMinutes / 60),
        minutes: scrollMinutes % 60
      });
    });
  }
});
calendar.render();  // 실제 화면에 그리기

// 서버 연결 실패 시 다시 시도
serverRetryBtn.addEventListener('click', () => {
  setServerStatus('loading');
  calendar.refetchEvents();
});

// 로그인이나 로그아웃할 때 새로고침 버튼을 누르지 않아도 캘린더의 강의 데이터를 다시 불러옴
window.refreshTeamCalendar = () => {
  calendar.refetchEvents();
};

// 상단의 일정 등록 버튼은 오늘 날짜로 바로 등록 가능
document.getElementById('addBtn').addEventListener('click', () => openCreate());
document.getElementById('cancelBtn').addEventListener('click', () => dialog.close());
document.getElementById('closeDateBtn').addEventListener('click', () => dateDialog.close());
document.getElementById('detailCloseBtn').addEventListener('click', () => detailDialog.close());

document.getElementById('createOnDateBtn').addEventListener('click', () => {
  dateDialog.close();
  openCreate(selectedDate);
});
document.getElementById('detailEditBtn').addEventListener('click', () => {
  if (!selectedEvent) return;
  detailDialog.close();
  openEdit(selectedEvent);
});

// 대화상자 바깥(어두운 영역)을 클릭하면 다이어로그 닫기
for (const modal of [dateDialog, detailDialog, dialog]) {
  modal.addEventListener('click', event => {
    if (event.target !== modal) return;
    const rect = modal.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right ||
                    event.clientY < rect.top || event.clientY > rect.bottom;
    if (outside) modal.close();
  });
}

// 새 일정은 POST, 수정은 PUT
form.addEventListener('submit', async event => {
  event.preventDefault();
  formError.textContent = '';

  const body = {
    title: titleInput.value.trim(),
    start_date: startInput.value,
    end_date: endInput.value,
    start_time: allDayInput.checked ? '' : startTimeInput.value,
    end_time: allDayInput.checked ? '' : endTimeInput.value,
    location: locationInput.value.trim(),
    color: colorInput.value,
    description: descriptionInput.value
  };

  // 입력값 검증
  if (!body.title) {
    formError.textContent = '제목을 입력하세요.';
    return;
  }

  if (!body.start_date || !body.end_date ||
      body.end_date < body.start_date) {
    formError.textContent = '시작 날짜와 종료 날짜를 확인하세요.';
    return;
  }

  if (!allDayInput.checked) {
    if (!body.start_time || !body.end_time) {
      formError.textContent = '시작·종료 시간을 입력하세요.';
      return;
    }

    if (
      `${body.end_date}T${body.end_time}` <=
      `${body.start_date}T${body.start_time}`
    ) {
      formError.textContent =
        '종료 날짜·시간은 시작 날짜·시간보다 늦어야 합니다.';
      return;
    }
  }

  try {
    const apiBody = toApiEvent(body);

    if (editingId !== null) {
      // 기존 개인 일정 수정
      await fetchTeamAPI(
        `events/${editingId}`,
        'PUT',
        apiBody
      );
    } else {
      // 새로운 개인 일정 등록
      await fetchTeamAPI('events', 'POST', apiBody);
    }

    dialog.close();
    editingId = null;
    calendar.refetchEvents();

  } catch (error) {
    console.error('개인 일정 저장 실패:', error);
    formError.textContent = error.message;
  }
});

// 실제 삭제 요청을 공통 함수로 관리
async function removeEvent(id, errorElement, modal) {
  if (!id || !confirm('이 일정을 삭제하시겠습니까?')) {
    return;
  }

  errorElement.textContent = '';

  try {
    // FastAPI를 통해 Supabase 일정 삭제
    await fetchTeamAPI(`events/${id}`, 'DELETE');

    modal.close();
    selectedEvent = null;
    editingId = null;

    calendar.refetchEvents();

  } catch (error) {
    console.error('개인 일정 삭제 실패:', error);
    errorElement.textContent = error.message;
  }
}

deleteBtn.addEventListener('click', () => removeEvent(editingId, formError, dialog));
document.getElementById('detailDeleteBtn').addEventListener('click', () => {  // 강의: 조회만 가능, 개인 일정: 수정/삭제 가능
  if (!selectedEvent) return;

  if (selectedEvent.extendedProps.type !== 'personal') {
    return;
  }

  removeEvent(
    selectedEvent.extendedProps.originalId,
    detailError,
    detailDialog
  );
});