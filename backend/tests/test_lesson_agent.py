import asyncio
from types import SimpleNamespace

import httpx
import openai
import pytest

from agent.ai import Ai, BadReplyError
from agent.checks import check_graph, check_quiz, graph_levels
from agent.lesson_agent import NothingToTeachError, create_lesson
from agent.source import Source

SOURCE = Source("Python lists", "Lists", "lists hold items " * 50, "captions")
PLAN = {
    "teaches_something": True, "is_programming": True, "title": "Python lists", "description": "Learn lists", "category": "Python", "difficulty": "Beginner",
    "estimated_time_minutes": 20, "primary_language": "Python", "starter_code_language": "python",
    "learning_objectives": ["Make a list"], "key_concepts": ["list"],
    "topics": [{"title": "Making lists", "points": ["Use brackets"]}, {"title": "Changing lists", "points": ["append"]}],
}
SUMMARY = f"## Making lists\n{'word ' * 200}\n## Changing lists\n{'word ' * 200}"
TASKS = {"practice_tasks": [{"title": f"Task {i}", "description": "Do it", "requirements": ["Works"], "starter_code": "items = []", "hints": ["Look at append"]} for i in (1, 2)]}


def quiz(third=1):
    return {"questions": [{"question": f"Question {i}?", "options": ["a", "b", "c", "d"], "correctAnswer": third if i == 2 else 1, "explanation": "Because."} for i in range(6)]}


def node(id, type="Process"):
    return {"id": id, "label": f"Idea {id}", "type": type, "explanation": "What it is."}


GRAPH = {
    "nodes": [node("1", "Start"), node("2"), node("3"), node("4"), node("5"), node("6", "End")],
    "edges": [{"source": s, "target": t, "label": "then"} for s, t in ("12", "13", "24", "45", "35", "56")],
}
ANSWERS = {"quiz_answers": [{"number": i, "answer": "B"} for i in range(1, 7)], "summary_problems": [], "tasks_problems": []}


class FakeAi:
    """Each kind of request takes its next reply from a list, and repeats the last one."""

    KINDS = {"Plan a lesson": "plan", "Check this lesson": "review", "Write the lesson's reading": "summary", "Write 6 to 8": "quiz", "Write 2 or 3": "tasks", "Map how": "graph"}

    def __init__(self, **replies):
        self.replies = {"plan": [PLAN], "summary": [SUMMARY], "quiz": [quiz()], "tasks": [TASKS], "graph": [GRAPH], "review": [ANSWERS]} | replies
        self.prompts = {kind: [] for kind in self.replies}

    async def text(self, _system, prompt):
        kind = next(kind for start, kind in self.KINDS.items() if prompt.startswith(start))
        self.prompts[kind].append(prompt)
        reply = self.replies[kind][min(len(self.prompts[kind]), len(self.replies[kind])) - 1]
        if isinstance(reply, Exception):
            raise reply
        return reply

    json = text

    def counts(self):
        return {kind: len(prompts) for kind, prompts in self.prompts.items()}


def run(ai):
    steps = []
    lesson = asyncio.run(create_lesson(ai, SOURCE, lambda step, **detail: steps.append((step, detail.get("parts")))))
    return lesson, steps


def test_good_first_draft_takes_six_requests_and_is_saved_whole():
    ai = FakeAi()
    lesson, steps = run(ai)
    assert set(ai.counts().values()) == {1}
    assert [s for s, _ in steps] == ["planning", "writing", *["written"] * 4, "checking"]
    assert lesson["unfinished_parts"] == []
    assert len(lesson["content"]["quiz"]["questions"]) == 6
    assert next(n for n in lesson["content"]["concept_graph"]["nodes"] if n["id"] == "5")["position"]["y"] == 350


def test_checker_never_sees_which_answers_are_marked_right():
    ai = FakeAi()
    run(ai)
    prompt = ai.prompts["review"][0]
    assert "B) b" in prompt and "correctAnswer" not in prompt and "Because." not in prompt


def test_wrong_answer_is_sent_back_and_only_the_quiz_is_rewritten():
    ai = FakeAi(quiz=[quiz(3), quiz()])
    lesson, steps = run(ai)
    assert ("fixing", ["quiz"]) in steps
    assert ai.counts() == {"plan": 1, "summary": 1, "quiz": 2, "tasks": 1, "graph": 1, "review": 2}
    assert "Question 3: a checker chose B, but D is marked right" in ai.prompts["quiz"][1]
    assert lesson["content"]["quiz"]["questions"][2]["correctAnswer"] == 1
    assert lesson["unfinished_parts"] == []


def test_question_that_stays_wrong_is_dropped_after_two_fixes():
    ai = FakeAi(quiz=[quiz(3)])
    lesson, _ = run(ai)
    assert ai.counts()["quiz"] == 3
    assert len(lesson["content"]["quiz"]["questions"]) == 5
    assert lesson["unfinished_parts"] == ["quiz"]


def test_broken_replies_are_retried_and_a_graph_that_never_works_is_left_out():
    lesson, _ = run(FakeAi(summary=[BadReplyError("cut off"), SUMMARY], graph=[{"nodes": [node("1", "Start")], "edges": []}]))
    assert lesson["content"]["raw_markdown"] == SUMMARY
    assert lesson["content"]["concept_graph"] == {"nodes": [], "edges": []}
    assert lesson["unfinished_parts"] == ["graph"]


def test_unusable_review_is_asked_for_again():
    ai = FakeAi(review=[BadReplyError("not JSON"), ANSWERS])
    lesson, _ = run(ai)
    assert ai.counts()["review"] == 2
    assert lesson["unfinished_parts"] == []


@pytest.mark.parametrize("review", [{}, {"quiz_answers": [None, {"number": 0, "answer": "A"}, {"number": 99, "answer": "A"}, {"number": 1}], "summary_problems": "none"}])
def test_review_with_odd_contents_does_not_crash_or_blame_a_question(review):
    lesson, _ = run(FakeAi(review=[review]))
    assert len(lesson["content"]["quiz"]["questions"]) == 6


def test_other_subjects_get_no_coding_tasks():
    ai = FakeAi(plan=[PLAN | {"is_programming": False, "primary_language": None}])
    lesson, steps = run(ai)
    assert ("writing", ["summary", "quiz", "graph"]) in steps
    assert ai.counts()["tasks"] == 0
    assert lesson["content"]["practice_tasks"] == [] and lesson["unfinished_parts"] == []


def test_stops_without_a_summary_a_tutorial_or_an_ai_service():
    with pytest.raises(RuntimeError, match="No usable summary"):
        run(FakeAi(summary=["too short"]))
    with pytest.raises(NothingToTeachError):
        run(FakeAi(plan=[{"teaches_something": False}]))
    ai = FakeAi(quiz=[ConnectionError("down")])
    with pytest.raises(ConnectionError):
        run(ai)
    assert ai.counts()["review"] == 0


def test_graph_checks_catch_loops_dead_ends_and_generic_labels():
    assert check_graph(GRAPH) == []
    loop = GRAPH | {"edges": [*GRAPH["edges"], {"source": "5", "target": "2"}]}
    assert graph_levels(loop) is None
    assert "loop" in check_graph(loop)[0]
    assert "don't exist" in check_graph(GRAPH | {"edges": [*GRAPH["edges"], {"source": "5", "target": "99"}]})[0]
    assert "generic" in check_graph(GRAPH | {"nodes": [GRAPH["nodes"][0] | {"label": "Core Fundamentals"}, *GRAPH["nodes"][1:]]})[0]


@pytest.mark.parametrize("junk", [None, "text", [], [None], ["a"], {"nodes": [None], "edges": ["x"]}, {"nodes": 1}])
def test_checks_survive_any_shape_of_reply(junk):
    assert check_graph(junk) and check_quiz(junk)


def test_ai_strips_fences_spots_cut_off_text_and_copes_without_json_mode():
    requests = []

    def service(content, finish_reason="stop", reject_json_mode=False):
        async def create(**request):
            requests.append("response_format" in request)
            if reject_json_mode and "response_format" in request:
                raise openai.BadRequestError("unsupported", response=httpx.Response(400, request=httpx.Request("POST", "http://x")), body=None)
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content), finish_reason=finish_reason)])
        return Ai(SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create))), "m")

    assert asyncio.run(service('```json\n{"a":1}\n```').json("", "")) == {"a": 1}
    for bad in (service('{"a":', "length"), service("sorry"), service("[1]"), service("")):
        with pytest.raises(BadReplyError):
            asyncio.run(bad.json("", ""))
    requests.clear()
    ai = service('{"a":1}', reject_json_mode=True)
    asyncio.run(ai.json("", ""))
    asyncio.run(ai.json("", ""))
    assert requests == [True, False, False]


def busy():
    return openai.InternalServerError("busy", response=httpx.Response(503, request=httpx.Request("POST", "http://x")), body=None)


def many_models(patience=0.05, **models):
    """An Ai whose models each take some seconds, then answer or fail."""
    asked = []

    async def create(model, **_):
        asked.append(model)
        seconds, reply = models[model]
        await asyncio.sleep(seconds)
        if isinstance(reply, Exception):
            raise reply
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=reply), finish_reason="stop")])

    return Ai(SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create))), list(models), patience=patience), asked


def test_a_model_that_hangs_is_overtaken_and_asked_last_next_time():
    ai, asked = many_models(stuck=(60, "{}"), quick=(0, '{"a": 1}'), spare=(0, "{}"))

    async def twice():
        return [await asyncio.wait_for(ai.json("", ""), 2) for _ in range(2)]

    assert asyncio.run(twice()) == [{"a": 1}] * 2
    assert asked == ["stuck", "quick", "quick"]


def test_another_model_is_asked_at_once_after_a_failure_or_bad_reply():
    ai, asked = many_models(patience=60, down=(0, busy()), muddled=(0, "not json"), good=(0, '{"a": 1}'))
    assert asyncio.run(asyncio.wait_for(ai.json("", ""), 2)) == {"a": 1}
    assert asked == ["down", "muddled", "good"]


def test_a_rejected_key_stops_at_once_and_total_failure_is_reported():
    rejected = openai.AuthenticationError("bad", response=httpx.Response(401, request=httpx.Request("POST", "http://x")), body=None)
    ai, asked = many_models(first=(0, rejected), second=(0, "{}"))
    with pytest.raises(openai.AuthenticationError):
        asyncio.run(ai.json("", ""))
    assert asked == ["first"]
    with pytest.raises(openai.InternalServerError):
        asyncio.run(many_models(a=(0, busy()), b=(0, busy()))[0].text("", ""))


def test_a_busy_service_does_not_throw_away_the_finished_parts():
    lesson, _ = run(FakeAi(quiz=[busy(), quiz()]))
    assert lesson["unfinished_parts"] == [] and len(lesson["content"]["quiz"]["questions"]) == 6
    lesson, _ = run(FakeAi(review=[busy()]))
    assert "word" in lesson["content"]["raw_markdown"] and "summary" in lesson["unfinished_parts"]
    with pytest.raises(openai.InternalServerError):
        run(FakeAi(summary=[busy()]))
