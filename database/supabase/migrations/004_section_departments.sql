begin;

-- A shared course code can be offered by different departments in each section.
-- Keep the existing course/section IDs so saved timetables remain linked.
alter table public.course_sections add column if not exists department varchar(120);

comment on column public.course_sections.department is
  'Opening department for this term and section, sourced from syllabus_files.course_metadata.department';

create index if not exists ix_course_sections_term_department
  on public.course_sections (term_id, department);

create or replace function public.refresh_crawled_department(p_section_id bigint)
returns void
language sql
set search_path = ''
as $$
  update public.course_sections s
  set department = source.department
  from (
    select left(nullif(btrim(f.course_metadata ->> 'department'), ''), 120) as department
    from public.syllabus_files f
    where f.course_section_id = p_section_id
      and nullif(btrim(f.course_metadata ->> 'department'), '') is not null
    order by case f.course_metadata ->> 'variant' when 'kor' then 0 when 'eng' then 1 else 2 end,
      f.synced_at desc, f.source_id
    limit 1
  ) source
  where s.id = p_section_id and s.department is distinct from source.department;
$$;

create or replace function public.sync_crawled_department()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' and old.course_section_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      99103, pg_catalog.hashtext(old.course_metadata ->> 'course_no')
    );
    perform public.refresh_crawled_department(old.course_section_id);
  end if;
  if tg_op = 'INSERT'
    or (tg_op = 'UPDATE' and new.course_section_id is distinct from old.course_section_id) then
    perform public.refresh_crawled_department(new.course_section_id);
  end if;
  return null;
end;
$$;

revoke execute on function public.refresh_crawled_department(bigint), public.sync_crawled_department()
  from public, anon, authenticated;
grant execute on function public.refresh_crawled_department(bigint) to service_role;
grant update (department) on public.course_sections to service_role;

-- Choose one source per section so the backfill is stable across language variants.
with source as (
  select distinct on (f.course_section_id)
    f.course_section_id,
    left(nullif(btrim(f.course_metadata ->> 'department'), ''), 120) as department
  from public.syllabus_files f
  where f.course_section_id is not null
    and nullif(btrim(f.course_metadata ->> 'department'), '') is not null
  order by f.course_section_id,
    case f.course_metadata ->> 'variant' when 'kor' then 0 when 'eng' then 1 else 2 end,
    f.synced_at desc, f.source_id
)
update public.course_sections s set department = source.department
from source
where s.id = source.course_section_id and s.department is distinct from source.department;

drop trigger if exists trg_sync_crawled_department on public.syllabus_files;
create trigger trg_sync_crawled_department
after insert or update of course_metadata, course_section_id or delete
on public.syllabus_files for each row execute function public.sync_crawled_department();

create or replace function public.search_planner_sections(
  p_term_id bigint default null, p_query text default null, p_weekday integer default null,
  p_course_code text default null, p_department text default null, p_course_type text default null
)
returns setof public.course_sections
language sql stable security invoker
set search_path = ''
as $$
  select s.*
  from public.course_sections s join public.courses c on c.id = s.course_id
  where (p_term_id is null or s.term_id = p_term_id)
    and (p_query is null or strpos(lower(c.course_name), lower(p_query)) > 0
      or strpos(lower(s.instructor_name), lower(p_query)) > 0
      or strpos(lower(c.course_code), lower(p_query)) > 0)
    and (p_course_code is null or c.course_code = p_course_code)
    and (p_department is null or s.department = p_department)
    and (p_course_type is null or c.course_type = p_course_type)
    and (p_weekday is null or exists (
      select 1 from public.class_meetings m where m.course_section_id = s.id and m.weekday = p_weekday
    ));
$$;

notify pgrst, 'reload schema';
commit;
