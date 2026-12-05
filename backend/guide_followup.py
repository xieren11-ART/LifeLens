"""Retrieve rental reading for the current guide question and cite the returned text."""
import re
from urllib.parse import urlencode, urlsplit

import zhihu_knowledge as kb
import zhihu_search
from guide_topic import GuideTopic, TOPICS, is_rental_reading, place_terms, reading_area, reading_title, search_query
from propertyguru import CampusMatch, locations
from rental_advice import source_link, summarize_documents
from student_rental import student_readings
from rental_guide import reference_readings


GENERAL = "新加坡留学租房"
GENERAL_QUERY = re.compile(r"(?:新加坡)?(?:留学(?:生)?)?(?:租房|租屋)(?:攻略|指南|经验)?[？?。！!\s]*")
MORE = re.compile(r"(?:还有(?:吗|呢|什么|别的|其他)|再来|再推荐|再讲|继续|换一|换几|换个|更多)")
ELABORATE = re.compile(r"展开|具体(?:点|些|一点|说)|详细(?:点|说)|举个例")
CONTINUATION = re.compile(rf"(?:{MORE.pattern}|{ELABORATE.pattern})(?:几?篇|几?条|一点|一些|的|吗|呢|[？?。！!\s])*")
EXPERIENCE = re.compile(r"租房|租屋|留学|学生公寓|攻略|指南|经验|房型|通勤|组屋|怎么选|如何选|\b(?:HDB|condo)\b", re.I)


def subject_for(question: str, history: list[dict]) -> tuple[str, bool]:
    previous = [m["content"] for m in history if m["role"] == "user"]
    if CONTINUATION.fullmatch(question.strip()):
        for text in reversed(previous):
            if not CONTINUATION.fullmatch(text.strip()):
                return text, bool(MORE.search(question))
    previous_guide = previous and (kb.GUIDANCE.search(previous[-1]) or EXPERIENCE.search(previous[-1]))
    new_subject = any(topic.search(question) for topic in TOPICS) or re.search(r"^那.+呢[？?]?$", question)
    if kb.GUIDANCE.search(question) or EXPERIENCE.search(question) or previous_guide and new_subject:
        earlier = previous[-1].strip(" ？?。！!").casefold() if previous else ""
        return question, bool(previous and (earlier == question.strip(" ？?。！!").casefold() or MORE.search(question)))
    return "", False


def answer(batch, question, subject, more, history, forbidden):
    topic = GuideTopic(subject)
    prior_questions = [turn["content"] for turn in reversed(history) if turn["role"] == "user"]
    places = next((found for text in [subject, *prior_questions, batch.question] if (found := locations(text))), [])
    query = search_query(subject, places)
    if GENERAL_QUERY.fullmatch(subject.strip()):
        query = " ".join([GENERAL, *place_terms(places)])
        if more:
            query += " 房型选择 通勤 居住体验"
    # The first assistant message is the search overview, before any user follow-up.
    prior_answers = []
    in_dialogue = False
    for turn in history:
        if turn["role"] == "user":
            in_dialogue = True
        elif in_dialogue:
            prior_answers.append(turn["content"])

    def relevant(doc):
        text = doc["title"] + " " + doc["passage"]
        if reading_area(places, doc["title"], doc["passage"]) == CampusMatch.OTHER:
            return False
        return (not topic.focused or topic.score(text) > 0) and not (
            more and any(reading_title(doc["title"]) in reading_title(previous) for previous in prior_answers))

    def articles(items):
        found = []
        for item in items:
            passage = (item.get("passage") or item.get("excerpt") or "").strip()
            title = item["title"]
            doc = {"kind": "知乎经验", "url": item["url"], "title": title, "passage": passage[:1600]}
            host = urlsplit(item["url"]).hostname or ""
            if (passage and (host == "zhihu.com" or host.endswith(".zhihu.com"))
                    and is_rental_reading(title, passage, topic)
                    and relevant(doc)):
                found.append(doc)
        # A matching campus and a guide title are more useful than a rental advertisement.
        return sorted(found, key=lambda d: (-reading_area(places, d["title"], d["passage"]), -topic.score(d["title"] + " " + d["passage"]),
                      -topic.score(d["title"]), not set(places).intersection(locations(d["title"])),
                      not re.search(r"经验|指南|避坑|怎么选|如何选|攻略", d["title"])))

    docs = []
    if batch.experience_enabled:
        docs = articles(zhihu_search.search_zhihu(query)["items"])
        if not docs:
            docs = articles(zhihu_search.public_rental_answers(query))
    status, knowledge = kb.search(subject) if batch.knowledge_enabled else (None, [])
    saved = [doc for doc in batch.guides if relevant(doc)]
    community = [doc for doc in saved if doc["kind"] == "知乎经验"]
    distinct_docs = {}
    for doc in docs:
        distinct_docs.setdefault(reading_title(doc["title"]), doc)
    notes = student_readings(subject, places) if batch.experience_enabled or batch.knowledge_enabled else []
    if more:
        notes = [d for d in notes if not any(d["title"] in a for a in prior_answers)]
    material = [*notes, *list(distinct_docs.values())[:4], *filter(relevant, knowledge), *community]
    if topic.focused or not batch.experience_enabled and not material:
        material.extend(doc for doc in saved if doc["kind"] != "知乎经验")
    numbered, seen, titles = [], set(), set()
    for doc in material:
        title = reading_title(doc["title"]) if doc["kind"] == "知乎经验" else ""
        key = doc["url"].split("?")[0] if doc["kind"] == "知乎经验" else doc["url"]
        if doc.get("student_note"):
            key = (key, doc["title"])
        key = key or (doc["title"], doc["passage"])
        if key not in seen and (not title or title not in titles):
            seen.add(key)
            titles.add(title)
            numbered.append(dict(doc, id=len(numbered) + 1))
    if numbered:
        context = "\n".join(f"{m['role']}：{m['content']}" for m in history)
        prompt = (f"最初需求：{batch.question}\n前面的对话（仅用于理解问题，不作为证据）：{context}\n"
                  f"本轮用户问题：{question}\n针对本轮问题回答。泛问租房攻略时优先讲房型选择、选区或通勤，"
                  "具体问题聚焦用户当下关心的条件。若用户想看更多，只补充有新资料支持的内容。")
        result = summarize_documents(prompt, numbered, forbidden, excerpt_topic=topic)
        if more:
            result["points"] = [point for point in result["points"] if not any(
                point["text"] in previous for previous in prior_answers)]
        if docs and (not topic.focused or more or notes and result["status"] == "extracts"):
            cited = {s["url"] for point in result["points"] for s in point["sources"]}
            additional = [source_link(d) for d in numbered if d["kind"] == "知乎经验" and d["url"] not in cited]
            if additional:
                result["points"].append({"text": "相关知乎文章", "sources": additional[:2]})
        if result["points"]:
            return result
    if batch.experience_enabled:
        if places and not more:
            alternatives = []
            for alert in reference_readings(subject, "experience"):
                source = alert["sources"][0]
                if (not locations(source["title"] + " " + alert["message"])
                        and not (more and any(source["title"] in prev for prev in prior_answers))):
                    alternatives.append({"kind": "知乎经验", "title": source["title"], "url": source["url"]})
            if alternatives:
                return {"status": "guide", "notice": "暂未找到能直接回答这个校区问题的摘录。",
                        "points": [{"text": "也可以参考这些新加坡通用租房攻略。", "sources": alternatives[:3]}]}
        link = "https://www.zhihu.com/search?" + urlencode({"type": "content", "q": query})
        notice = "这次没有找到更多能补充上轮回答的资料。" if more else "这次没有取得能回答这个问题的相关摘录。"
        return {"status": "insufficient", "notice": notice, "points": [{"text": "可以继续查看知乎搜索结果。",
                "sources": [{"kind": "知乎搜索", "title": "在知乎查看相关内容", "url": link}]}]}
    return {"status": "insufficient", "points": [],
            "notice": kb.MESSAGES.get(status, "本批资料中没有能回答这个问题的挂牌或指南。")}
