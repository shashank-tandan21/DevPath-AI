"""Rules a lesson must meet that code can check on its own.

Each check returns a list of problems, worded so they can be sent straight back to the AI as
instructions. An empty list means it passed. The AI wrote the input, so nothing about its shape is assumed.
"""
import re

NODE_TYPES = ["Start", "Process", "Display", "Decision", "Error", "End"]
GENERIC_LABELS = re.compile(
    r"(start: .*overview|core fundamentals|key concept.*|prerequisites( & setup)?|advanced techniques?|best practices"
    r"|common pitfalls|next steps.*|practical application|introduction|conclusion)",
    re.IGNORECASE,
)


def _get(item, key):
    return item.get(key) if isinstance(item, dict) else None


def _is_text(value) -> bool:
    return isinstance(value, str) and value.strip() != ""


def _is_text_list(value) -> bool:
    return isinstance(value, list) and len(value) > 0 and all(map(_is_text, value))


def check_plan(plan) -> list[str]:
    problems = [f'"{field}" is missing.' for field in ("title", "description", "category", "difficulty") if not _is_text(_get(plan, field))]
    problems += [f'"{field}" must be a list of text.' for field in ("learning_objectives", "key_concepts") if not _is_text_list(_get(plan, field))]
    topics = _get(plan, "topics")
    if not isinstance(topics, list) or len(topics) < 2 or not all(_is_text(_get(t, "title")) and _is_text_list(_get(t, "points")) for t in topics):
        problems.append('"topics" must hold at least 2 topics, each with a "title" and a list of "points".')
    return problems


def check_summary(markdown, min_words: int) -> list[str]:
    if not _is_text(markdown):
        return ["The summary is missing."]
    problems = []
    words = len(markdown.split())
    if words < min_words:
        problems.append(f"The summary has {words} words. It needs at least {min_words}.")
    if len(re.findall(r"^## ", markdown, re.MULTILINE)) < 2:
        problems.append('The summary needs at least 2 sections with "## " headings.')
    if len(re.findall(r"^```", markdown, re.MULTILINE)) % 2:
        problems.append("A code block is not closed.")
    return problems


def question_problems(question) -> list[str]:
    problems = []
    if not _is_text(_get(question, "question")):
        problems.append("the question text is missing")
    options = _get(question, "options")
    if not _is_text_list(options) or len(options) != 4:
        problems.append("it needs exactly 4 text options")
    elif len({option.strip() for option in options}) != 4:
        problems.append("two options are the same")
    if type(_get(question, "correctAnswer")) is not int or not 0 <= question["correctAnswer"] <= 3:
        problems.append('"correctAnswer" must be a number from 0 to 3')
    if not _is_text(_get(question, "explanation")):
        problems.append("the explanation is missing")
    return problems


def check_quiz(questions) -> list[str]:
    if not isinstance(questions, list):
        return ['"questions" must be a list.']
    problems = [f"Question {i}: {p}." for i, q in enumerate(questions, 1) for p in question_problems(q)]
    if not 5 <= len(questions) <= 10:
        problems.append(f"There are {len(questions)} questions. Write 5 to 10.")
    if len({str(_get(q, "question")) for q in questions}) != len(questions):
        problems.append("Two questions are the same.")
    return problems


def task_problems(task) -> list[str]:
    problems = [f"the {name} is missing" for field, name in (("title", "title"), ("description", "description"), ("starter_code", "starter code")) if not _is_text(_get(task, field))]
    problems += [f'"{field}" must be a list of text' for field in ("requirements", "hints") if not _is_text_list(_get(task, field))]
    return problems


def check_tasks(tasks) -> list[str]:
    if not isinstance(tasks, list):
        return ['"practice_tasks" must be a list.']
    problems = [f"Task {i}: {p}." for i, task in enumerate(tasks, 1) for p in task_problems(task)]
    if not 2 <= len(tasks) <= 4:
        problems.append(f"There are {len(tasks)} tasks. Write 2 to 4.")
    return problems


def graph_levels(graph: dict) -> dict[str, int] | None:
    """Which row each box belongs on: one below the lowest box leading to it. None if the arrows loop."""
    levels = {str(n["id"]): 0 for n in graph["nodes"]}
    edges = [(str(e["source"]), str(e["target"])) for e in graph["edges"]]
    waiting_for = dict.fromkeys(levels, 0)
    for _, target in edges:
        waiting_for[target] += 1
    ready = [node for node, count in waiting_for.items() if count == 0]
    done = 0
    while ready:
        node = ready.pop(0)
        done += 1
        for source, target in edges:
            if source == node:
                levels[target] = max(levels[target], levels[node] + 1)
                waiting_for[target] -= 1
                if waiting_for[target] == 0:
                    ready.append(target)
    return levels if done == len(levels) else None


def check_graph(graph) -> list[str]:
    nodes, edges = _get(graph, "nodes"), _get(graph, "edges")
    if not isinstance(nodes, list) or not isinstance(edges, list):
        return ['"nodes" and "edges" must be lists.']
    problems = []
    ids = {str(_get(n, "id")) for n in nodes}
    if not 6 <= len(nodes) <= 16:
        problems.append(f"There are {len(nodes)} nodes. Use 6 to 16.")
    if len(ids) != len(nodes) or any(_get(n, "id") is None for n in nodes):
        problems.append('Every node needs its own "id".')
    for n in nodes:
        label = _get(n, "label")
        if not _is_text(label):
            problems.append(f"Node {_get(n, 'id')} has no label.")
        elif GENERIC_LABELS.fullmatch(label.strip()):
            problems.append(f'"{label}" is generic. Name something specific from the source.')
        if not _is_text(_get(n, "explanation")):
            problems.append(f"Node {_get(n, 'id')} has no explanation.")
        if _get(n, "type") not in NODE_TYPES:
            problems.append(f"Node {_get(n, 'id')} has an unknown type. Use one of {', '.join(NODE_TYPES)}.")
    for kind in ("Start", "End"):
        if sum(_get(n, "type") == kind for n in nodes) != 1:
            problems.append(f"There must be exactly one {kind} node.")
    ends = [(str(_get(e, "source")), str(_get(e, "target"))) for e in edges]
    broken = sum(source not in ids or target not in ids for source, target in ends)
    if broken:
        problems.append(f"{broken} edges point to nodes that don't exist.")
    linked = {node for pair in ends for node in pair}
    loose = [str(_get(n, "label")) for n in nodes if str(_get(n, "id")) not in linked]
    if loose:
        problems.append(f"Not connected to anything: {', '.join(loose)}.")
    if not problems and graph_levels(graph) is None:
        problems.append("The arrows form a loop. They must only lead forward.")
    return problems
