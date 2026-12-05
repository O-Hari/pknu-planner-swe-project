import unittest
from copy import deepcopy

from fastapi.testclient import TestClient

from api.main import app
from api.supabase import authenticated_supabase, public_supabase


class SectionDepartmentTests(unittest.TestCase):
    def setUp(self):
        course = {
            "id": 10, "course_code": "105635", "course_name": "캡스톤디자인",
            "department": "식품공학전공", "credits": 3, "course_type": "전공선택",
        }
        self.sections = [
            {
                "id": section_id, "term_id": 1, "section_code": section_code,
                "department": department, "course": deepcopy(course),
                "instructor_name": None, "room_summary": None,
                "capacity": None, "enrolled_count": None, "meetings": [],
            }
            for section_id, section_code, department in [
                (1, "101", "미생물학과"), (2, "102", "환경공학전공"),
            ]
        ]
        self.calls = []
        owner = self

        class Database:
            async def rest(self, table, method="GET", *, params=None, data=None):
                owner.calls.append((table, params, data))
                if table == "rpc/search_planner_sections":
                    return [deepcopy(s) for s in owner.sections
                            if data["p_department"] is None or s["department"] == data["p_department"]]
                if table == "course_sections":
                    return [deepcopy(s) for s in owner.sections if params["id"] == f"eq.{s['id']}"]
                if table == "timetables":
                    return [{
                        "id": 1, "term_id": 1, "title": "내 시간표", "is_primary": True,
                        "created_at": "2026-12-04T00:00:00Z", "updated_at": "2026-12-04T00:00:00Z",
                        "term": {"id": 1, "academic_year": 2026, "term_code": "2",
                                 "display_name": "2026학년도 2학기", "starts_on": None, "ends_on": None},
                        "sections": [{"course_section_id": s["id"], "added_at": "2026-12-04T00:00:00Z",
                                      "section": deepcopy(s)} for s in owner.sections],
                    }]
                raise AssertionError(f"Unexpected database request: {table}")

        db = Database()
        app.dependency_overrides[public_supabase] = lambda: db
        app.dependency_overrides[authenticated_supabase] = lambda: (db, "test-user")
        self.client = TestClient(app)
        self.addCleanup(app.dependency_overrides.clear)
        self.addCleanup(self.client.close)

    def test_search_keeps_different_departments_for_shared_course(self):
        response = self.client.get("/api/v1/sections", params={"course_code": "105635"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([s["department"] for s in response.json()], ["미생물학과", "환경공학전공"])
        self.assertIn("section_code,department,", self.calls[0][1]["select"])

    def test_department_filter_is_forwarded_with_section_department_in_response(self):
        response = self.client.get("/api/v1/sections", params={"department": "환경공학전공"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([s["id"] for s in response.json()], [2])
        self.assertEqual(self.calls[0][2]["p_department"], "환경공학전공")

    def test_section_detail_returns_opening_department(self):
        response = self.client.get("/api/v1/sections/1")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["department"], "미생물학과")
        self.assertIn("section_code,department,", self.calls[0][1]["select"])

    def test_saved_timetable_keeps_each_section_department(self):
        response = self.client.get("/api/v1/timetables/1")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([s["section"]["department"] for s in response.json()["sections"]],
                         ["미생물학과", "환경공학전공"])
        self.assertIn("section_code,department,", self.calls[0][1]["select"])


if __name__ == "__main__":
    unittest.main()
