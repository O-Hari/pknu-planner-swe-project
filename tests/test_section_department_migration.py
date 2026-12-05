"""Run against a disposable local PostgreSQL: set POSTGRES_BIN to its bin directory.

Requires psycopg. Never connects to the project's Supabase database.
"""

import importlib.util
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import unittest


@unittest.skipUnless(os.environ.get("POSTGRES_BIN") and importlib.util.find_spec("psycopg"),
                     "Set POSTGRES_BIN and install psycopg for isolated migration tests")
class SectionDepartmentMigrationTests(unittest.TestCase):
    def test_backfill_filter_and_future_sync_preserve_section_ids(self):
        import psycopg

        binary = Path(os.environ["POSTGRES_BIN"])
        root = Path(tempfile.mkdtemp(prefix="pknu-department-postgres-")).resolve()
        self.assertTrue(root.is_relative_to(Path(tempfile.gettempdir()).resolve()))
        data = root / "data"
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]

        def run(name, *args):
            # PostgreSQL's Windows child processes can retain inherited pipe handles.
            # A log file lets pg_ctl return as soon as the server is ready.
            log_path = root / f"{name}.log"
            with log_path.open("wb") as log:
                result = subprocess.run([str(binary / name), *map(str, args)], stdout=log,
                                        stderr=subprocess.STDOUT, timeout=90,
                                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if result.returncode:
                self.fail(log_path.read_bytes().decode(errors="replace"))

        run("initdb", "-D", data, "-U", "postgres", "--auth=trust", "--no-locale", "--encoding=UTF8")
        run("pg_ctl", "-D", data, "-l", root / "postgres.log", "-o", f"-h 127.0.0.1 -p {port}", "-w", "start")
        try:
            with psycopg.connect(host="127.0.0.1", port=port, user="postgres", dbname="postgres",
                                 autocommit=True, connect_timeout=10) as db:
                db.execute("""
                    create role anon;
                    create role authenticated;
                    create role service_role bypassrls;
                    create schema auth;
                    create function auth.uid() returns uuid language sql as 'select null::uuid';
                    create schema storage;
                    create table storage.buckets (
                      id text primary key, name text, public boolean, file_size_limit bigint
                    );
                """)
                migrations = Path(__file__).resolve().parents[1] / "database/supabase/migrations"
                for name in ("001_core_schema.sql", "002_syllabus_files.sql", "003_planner_api.sql"):
                    db.execute((migrations / name).read_text(encoding="utf-8"))

                def add_file(source_id, section, department, variant="kor"):
                    metadata = json.dumps({"year": 2026, "term": "2", "course_no": "105635",
                                           "course_name": "캡스톤디자인", "section": section,
                                           "department": department, "variant": variant, "meetings": []})
                    db.execute("""
                        insert into public.syllabus_files (
                          source_id, course_title, attachment_name, crawler_relative_path,
                          storage_path, content_sha256, file_size_bytes, course_metadata
                        ) values (%s, '캡스톤디자인', 'test.pdf', 'test.pdf', 'test.pdf', %s, 1, %s::jsonb)
                    """, (source_id, "a" * 64, metadata))

                add_file("micro-kor", "101", "미생물학과")
                add_file("environment-kor", "102", "환경공학전공")
                db.execute("""
                    insert into public.timetables (user_id, term_id)
                    select 'test-user', term_id from public.course_sections limit 1;
                    insert into public.timetable_sections (timetable_id, course_section_id)
                    select t.id, s.id from public.timetables t cross join public.course_sections s;
                """)
                ids = db.execute("select id, course_id, section_code from public.course_sections order by id").fetchall()
                links = db.execute("select timetable_id, course_section_id from public.timetable_sections order by 2").fetchall()
                migration = (migrations / "004_section_departments.sql").read_text(encoding="utf-8")
                db.execute(migration)
                db.execute(migration)  # Safe to rerun after an interrupted deployment.

                with self.subTest("backfill and existing timetable links"):
                    self.assertEqual(db.execute("select id, course_id, section_code from public.course_sections order by id").fetchall(), ids)
                    self.assertEqual(db.execute("select timetable_id, course_section_id from public.timetable_sections order by 2").fetchall(), links)
                    self.assertEqual(db.execute("select section_code, department from public.course_sections order by section_code").fetchall(),
                                     [("101", "미생물학과"), ("102", "환경공학전공")])

                with self.subTest("public search filters the section department"):
                    db.execute("set role anon")
                    self.assertEqual(db.execute("select section_code from public.search_planner_sections(p_department => '환경공학전공')").fetchall(), [("102",)])
                    db.execute("reset role")

                with self.subTest("service-role inserts and corrections sync automatically"):
                    db.execute("set role service_role")
                    add_file("computer-kor", "103", "컴퓨터공학전공")
                    db.execute("""update public.syllabus_files
                                  set course_metadata = jsonb_set(course_metadata, '{department}', to_jsonb('환경공학과'::text))
                                  where source_id = 'environment-kor'""")
                    db.execute("reset role")
                    self.assertEqual(db.execute("select section_code, department from public.course_sections order by section_code").fetchall(),
                                     [("101", "미생물학과"), ("102", "환경공학과"), ("103", "컴퓨터공학전공")])

                with self.subTest("Korean variant takes precedence and deletion uses remaining source"):
                    add_file("micro-eng", "101", "영문 대체 학과", "eng")
                    self.assertEqual(db.execute("select department from public.course_sections where section_code = '101'").fetchone()[0], "미생물학과")
                    db.execute("set role service_role")
                    db.execute("delete from public.syllabus_files where source_id = 'micro-kor'")
                    db.execute("reset role")
                    self.assertEqual(db.execute("select department from public.course_sections where section_code = '101'").fetchone()[0], "영문 대체 학과")

                with self.subTest("public users cannot modify section departments"):
                    self.assertFalse(db.execute("select has_column_privilege('anon', 'public.course_sections', 'department', 'UPDATE')").fetchone()[0])
                    self.assertFalse(db.execute("select has_function_privilege('anon', 'public.refresh_crawled_department(bigint)', 'EXECUTE')").fetchone()[0])
        finally:
            run("pg_ctl", "-D", data, "-w", "stop", "-m", "fast")


if __name__ == "__main__":
    unittest.main()
