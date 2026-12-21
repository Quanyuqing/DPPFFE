import json
import re
import secrets
from io import BytesIO
from zipfile import ZipFile

from pydantic import BaseModel, Field, ValidationError, model_validator

KINDS = [
    "单选题",
    "多选题",
    "判断题",
    "填空题",
    "简答题",
    "计算题",
    "论述题",
    "编程题",
    "应用题",
]

CHOICE_BLANK = re.compile(r"[（(]\s*[　\s]*[）)]")
KIND_ALIASES = {
    "选择题": "单选题",
    "单项选择题": "单选题",
    "多项选择题": "多选题",
    "不定项选择题": "多选题",
    "是非题": "判断题",
    "正误题": "判断题",
    "对错题": "判断题",
    "程序题": "编程题",
    "程序设计题": "编程题",
    "代码题": "编程题",
    "改错题": "编程题",
    "程序改错题": "编程题",
    "程序填空题": "编程题",
    "操作题": "应用题",
}
SECTION_KINDS = {
    "单项选择题": "单选题",
    "多项选择题": "多选题",
    "不定项选择题": "多选题",
    "选择题": "单选题",
    "单选题": "单选题",
    "多选题": "多选题",
    "判断题": "判断题",
    "填空题": "填空题",
    "简答题": "简答题",
    "计算题": "计算题",
    "应用题": "应用题",
    "操作题": "应用题",
    "论述题": "论述题",
    "编程题": "编程题",
    "程序题": "编程题",
    "程序设计题": "编程题",
    "改错题": "编程题",
    "程序改错题": "编程题",
    "程序填空题": "编程题",
}
KIND_WORDS = "|".join(sorted(SECTION_KINDS, key=len, reverse=True))
SECTION_HEADING = re.compile(
    r"^\s*(?:(?:[（(]?[一二三四五六七八九十]+[）)]?|[（(]\d+[）)])\s*[．.、:：]?\s*)?"
    r"(" + KIND_WORDS + r")\s*(?:[（(][^\n]*)?\s*[:：]?\s*$"
)
PART_HEADING = re.compile(
    r"^\s*第\s*[一二三四五六七八九十\d]+\s*部分\s*(?:[：:·\-—]?\s*[^\n]*)?$"
)
CHAPTER_HEADING = re.compile(r"^\s*第\s*[^\n]{1,12}章[^\n]*$")
QUESTION_START = re.compile(r"^\s*(?:第\s*)?(\d+)\s*(?:[.、．)）]|题[：:]?)\s*")
OPTION_PREFIX = re.compile(
    r"^\s*(?:[•·▪●○\-*]\s*)?(?:[（(]\s*[A-Ha-h]\s*[）)]\s*[.．、:：]?|[A-Ha-h]\s*[.．、:：)）])\s*"
)
ANSWER_TAIL = r"[。．.；;，,\s]+$"
JUDGE_TRUE = {"对", "正确", "√", "✓", "✔", "是", "T", "TRUE"}
JUDGE_FALSE = {"错", "错误", "×", "✗", "✘", "否", "F", "FALSE"}


class InvalidQuestions(ValueError):
    """A user-facing import error with a specific explanation."""


def uid():
    return secrets.token_hex(8)


def normalize_kind(kind):
    kind = str(kind or "").strip()
    if kind and not kind.endswith("题"):
        kind += "题"
    return KIND_ALIASES.get(kind, kind)


def clean_option(value):
    text = OPTION_PREFIX.sub("", str(value).strip(), count=1)
    return re.sub(r"^\s*[•·▪●○]\s*", "", text).strip()


class Question(BaseModel):
    id: str = Field(default_factory=uid, max_length=60)
    stem: str = Field(min_length=1, max_length=12000)
    kind: str = "简答题"
    chapter: str = Field(default="综合练习", max_length=80)
    level: str = "基础"
    options: list[str] = Field(default_factory=list, max_length=8)
    answer: str = Field(default="", max_length=8000)
    source: str = "题库原答"
    explanation: str = Field(default="", max_length=10000)
    pitfall: str = Field(default="", max_length=2000)

    @model_validator(mode="after")
    def normalize(self):
        self.stem = self.stem.strip()
        self.kind = normalize_kind(self.kind)
        if not self.stem or self.kind not in KINDS:
            raise ValueError("请核对题干与题型")
        self.chapter = self.chapter.strip() or "综合练习"
        self.answer = self.answer.strip()
        if self.kind == "判断题":
            self.options = ["正确", "错误"]
            value = re.sub(ANSWER_TAIL, "", self.answer).strip()
            value = re.sub(r"^[（(【\[]+\s*|\s*[）)】\]]+$", "", value).upper()
            if value not in JUDGE_TRUE | JUDGE_FALSE:
                if value.startswith(("正确", "对", "√", "✓", "✔", "是")):
                    value = "对"
                elif value.startswith(
                    ("不正确", "不对", "错误", "错", "×", "✗", "✘", "否")
                ):
                    value = "错"
            self.answer = (
                "A"
                if value in JUDGE_TRUE
                else "B"
                if value in JUDGE_FALSE
                else self.answer
            )
        if self.kind in KINDS[:3]:
            if self.kind != "判断题":
                self.options = [clean_option(v) for v in self.options if str(v).strip()]
            if len(self.options) < 2 or not all(self.options):
                raise ValueError("选项不足或有空选项")
            a = re.sub(r"[。．.]+$", "", self.answer.upper())
            a = re.sub(r"[、,，;；\s]", "", a)
            if a and (
                any(v not in "ABCDEFGH"[: len(self.options)] for v in a)
                or (self.kind != "多选题" and len(a) != 1)
            ):
                raise ValueError("请核对选项和答案")
            self.answer = "".join(sorted(set(a)))
        elif self.kind == "填空题":
            self.answer = re.sub(r"[。；;，,\s]+$", "", self.answer)
            self.options = []
        else:
            self.options = []
        if not self.answer:
            self.source = "待补充"
        elif self.source not in ("手动确认", "AI 生成", "题库原答"):
            self.source = "题库原答"
        return self


def extract(name, raw, layout=False):
    ext = name.lower().split(".")[-1]
    buf = BytesIO(raw)
    if ext in ["docx", "xlsx"]:
        with ZipFile(buf) as z:
            if (
                len(z.filelist) > 4000
                or sum(f.file_size for f in z.filelist) > 28_000_000
            ):
                raise ValueError("文档过大，请拆分后上传")
            if ext == "docx":
                from defusedxml.ElementTree import fromstring

                root = fromstring(z.read("word/document.xml"))
                body = root.find(".//{*}body")
                if body is None:
                    return "\n".join(
                        "".join(x.text or "" for x in p.findall(".//{*}t"))
                        for p in root.findall(".//{*}p")
                    )
                lines = []
                for child in body:
                    tag = child.tag.rsplit("}", 1)[-1]
                    if tag == "p":
                        lines.append(
                            "".join(x.text or "" for x in child.findall(".//{*}t"))
                        )
                    elif tag == "tbl":
                        for tr in child.findall("./{*}tr"):
                            cells = []
                            for tc in tr.findall("./{*}tc"):
                                parts = [
                                    "".join(
                                        x.text or "" for x in p.findall(".//{*}t")
                                    ).strip()
                                    for p in tc.findall(".//{*}p")
                                ]
                                cells.append(" ".join(p for p in parts if p))
                            if any(cells):
                                lines.append("| " + " | ".join(cells) + " |")
                return "\n".join(lines)
        from openpyxl import load_workbook

        wb = load_workbook(buf, read_only=True, data_only=True, keep_links=False)
        try:
            rows = wb.active.iter_rows(values_only=True, max_col=22, max_row=502)
            head = [str(v).strip() for v in next(rows)]
            a = []
            for row in rows:
                d = {k: str(v).strip() for k, v in zip(head, row) if v is not None}
                if not d:
                    continue
                kind = d.get("题型", "")
                opts = [d.get(x, d.get("选项" + x, "")) for x in "ABCDEFGH"]
                stem = d.get("题目", d.get("题干", ""))
                if not stem:
                    raise ValueError("首行需要「题目」列；选项列用 A、B、C、D")
                a.append(
                    make(
                        stem,
                        [v for v in opts if v],
                        d.get("答案", ""),
                        d.get("章节", ""),
                        kind,
                        d.get("解析", ""),
                    )
                )
            return a
        finally:
            wb.close()
    if ext == "pdf":
        from pypdf import PdfReader

        doc = PdfReader(buf)
        if len(doc.pages) > 100:
            raise ValueError("单份最多 100 页，请先拆分")
        if layout:
            return "\n".join(
                page.extract_text(extraction_mode="layout") or "" for page in doc.pages
            )
        return "\n".join(page.extract_text() or "" for page in doc.pages)
    if ext not in ("txt", "md", "json"):
        raise ValueError("支持 PDF、DOCX、XLSX、TXT、MD、JSON")
    text = raw.decode("utf-8-sig")
    return json.loads(text) if ext == "json" else text


def make(stem, opts, answer, chapter, kind, exp):
    kind = normalize_kind(kind)
    probe = re.sub(ANSWER_TAIL, "", str(answer).strip())
    if (
        kind == "单选题"
        and opts
        and re.fullmatch(r"[A-H](?:[、,，;；\s]*[A-H])+", probe.upper())
    ):
        kind = "多选题"
    if not kind:
        if opts:
            kind = "多选题" if len(re.findall("[A-H]", probe.upper())) > 1 else "单选题"
        elif probe.upper() in JUDGE_TRUE | JUDGE_FALSE:
            kind = "判断题"
        elif re.search(r"【\s*】|_{3,}|＿{3,}", stem):
            kind = "填空题"
        else:
            kind = "简答题"
    if (
        kind == "简答题"
        and re.fullmatch(r"[A-H]", probe.upper())
        and CHOICE_BLANK.search(stem)
    ):
        raise InvalidQuestions(
            "疑似选择题缺少 A–D 选项。请检查题号与选项格式，或勾选「AI 识别」自动补全选项和公式。"
        )
    return Question(
        stem=stem,
        options=opts,
        chapter=chapter,
        kind=kind,
        answer=answer,
        explanation=exp,
    ).model_dump()


MD_ANSWER_HEADING = re.compile(
    r"(?m)^\s*#{1,3}\s+(?:完整)?(?:参考答案|答案汇总|答案与解析|参考答案与解析)[^\n]*$"
)
MD_H2 = re.compile(r"^\s*##\s+(.+?)\s*$")
MD_H3_Q = re.compile(r"^\s*###\s+(?:第\s*)?(\d+)\s*(?:[.、．)）]|题[：:]?)?\s*(.*)$")
MD_OPTION_LINE = re.compile(r"^\s*(?:[-*+]\s+)?([A-H])[.、．)）:：]\s*(.+?)\s*$")
MD_TABLE_SEP = re.compile(r"^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$")
PAPER_LABEL = re.compile(
    r"((?:20\d{2}\s*年?\s*)?(?:期末|期中|模拟|真题|练习|测试)?(?:试卷|模拟卷|真题卷|期末卷|期中卷|练习卷|样卷|套卷|真题)\s*[一二三四五六七八九十\dA-Za-z]*)"
)


def detect_paper_label(text="", filename=""):
    first_h1 = ""
    for line in (text or "").splitlines()[:15]:
        s = line.strip()
        if s.startswith("# "):
            first_h1 = s[2:].strip()
            break
    for source in (first_h1, filename or ""):
        m = PAPER_LABEL.search(source)
        if m:
            label = re.sub(r"\s+", "", m[1]).strip("·-_ ")
            if label:
                return label[:24]
    return ""


def apply_paper_prefix(questions, label):
    label = str(label or "").strip()[:24]
    if not label:
        return questions
    prefix = label + " / "
    for q in questions:
        ch = str(q.get("chapter") or "综合练习").strip()
        if not ch.startswith(prefix):
            q["chapter"] = (prefix + ch)[:80]
    return questions


def _clean_md_cell(value):
    text = re.sub(r"\*+", "", value.strip())
    text = text.replace("\\*", "").replace("\\", "").strip()
    return text


def _section_key(heading):
    cleaned = re.sub(r"^\s*#{1,6}\s+", "", heading).strip()
    m = re.match(
        r"^(?:[（(]?([一二三四五六七八九十]+)[）)]?\s*[．.、:：]\s*)?(.+)$", cleaned
    )
    num = m[1] if m and m[1] else ""
    rest = m[2] if m else cleaned
    for word in sorted(SECTION_KINDS, key=len, reverse=True):
        if word in rest:
            return (num, word)
    return (num, re.sub(r"(?:参考答案|参考步骤|答案|解析).*$", "", rest).strip())


def _parse_md_answer_tail(tail_text):
    answers = {}
    explanations = {}
    section_answers = {}
    blocks = []
    cur_head = ""
    cur_lines = []
    in_fence = False
    for raw in tail_text.splitlines():
        s = raw.strip()
        if s.startswith("```"):
            in_fence = not in_fence
            cur_lines.append(raw)
            continue
        if not in_fence and re.match(r"^\s*#{2,3}\s+", raw):
            if cur_head or cur_lines:
                blocks.append((cur_head, "\n".join(cur_lines).strip()))
            cur_head = re.sub(r"^\s*#{2,3}\s+", "", raw).strip()
            cur_lines = []
            continue
        cur_lines.append(raw)
    if cur_head or cur_lines:
        blocks.append((cur_head, "\n".join(cur_lines).strip()))

    for head, body in blocks:
        if not body:
            continue
        table_found = False
        for line in body.splitlines():
            s = line.strip()
            if not s.startswith("|") or MD_TABLE_SEP.match(s):
                continue
            cells = [c.strip() for c in s.strip("|").split("|")]
            if len(cells) >= 2 and len(cells) % 2 == 0:
                pairs = []
                for idx in range(0, len(cells), 2):
                    k = _clean_md_cell(cells[idx])
                    v = _clean_md_cell(cells[idx + 1])
                    if k.isdigit() and v:
                        pairs.append((k, v))
                if pairs:
                    table_found = True
                    for k, v in pairs:
                        answers[k] = v
        for m in re.finditer(
            r"(?m)^\s*>\s*\*{0,2}\\?\*?\s*第\s*(\d+)\s*题[^\n:：]*[:：]\s*(.+)$",
            body,
        ):
            explanations[m[1]] = m[2].strip()
        if not table_found:
            for k, v in re.findall(
                r"(?m)(?:^|\s)(\d+)\s*[.、．:：]\s*([A-H]+|正确|错误|对|错)(?=\s|$)",
                body,
            ):
                answers.setdefault(k, v.strip())
        if head and not table_found:
            num, word = _section_key(head)
            if word:
                section_answers[word] = body
            if num:
                section_answers[num] = body
    return answers, explanations, section_answers


_MD_INLINE_ANS = re.compile(
    r"^\s*(?:\*{1,2})?\s*(?:参考|标准|正确)?答案\s*[：:]\s*(.+?)\s*(?:\*{1,2})?\s*$"
)
_MD_INLINE_EXP = re.compile(
    r"^\s*(?:>\s*)?(?:\*{1,2})?\s*(?:答案解析|解析|详解|注)\s*[：:]\s*(.+?)\s*(?:\*{1,2})?\s*$"
)
_EMPTY_ANS_PLACEHOLDERS = {"暂未收录", "待补充", "无", "暂无", "略"}


def _split_md_question(lines):
    stem_lines = []
    opts = []
    notes = []
    inline_ans = ""
    after_meta = False
    in_fence = False
    for raw in lines:
        s = raw.strip()
        if s.startswith("```"):
            in_fence = not in_fence
            if after_meta:
                notes.append(raw)
            elif opts:
                opts[-1] += "\n" + raw
            else:
                stem_lines.append(raw)
            continue
        if not in_fence:
            if s == "---":
                continue
            am = _MD_INLINE_ANS.match(raw)
            if am:
                val = re.sub(r"^\*{1,2}|\*{1,2}$", "", am[1]).strip()
                cleaned = re.sub(r"[。；;.!！]+$", "", val).strip()
                if cleaned not in _EMPTY_ANS_PLACEHOLDERS:
                    inline_ans = val
                after_meta = True
                continue
            em = _MD_INLINE_EXP.match(raw)
            if em and (opts or after_meta or re.match(r"^\s*>", raw)):
                notes.append(re.sub(r"^\s*>\s*", "", raw).strip())
                after_meta = True
                continue
            m = MD_OPTION_LINE.match(raw)
            if m and not after_meta and len(opts) < 8:
                expected = "ABCDEFGH"[len(opts)]
                if m[1] == expected:
                    opts.append(m[2].strip())
                    continue
        if after_meta:
            if s:
                notes.append(raw.rstrip())
        elif opts:
            if s:
                opts[-1] += "\n" + raw.rstrip()
        else:
            stem_lines.append(raw)
    stem = "\n".join(stem_lines).strip()
    note = "\n".join(notes).strip()
    return stem, opts, inline_ans, note


def _parse_markdown_exam(text):
    split = MD_ANSWER_HEADING.split(text, maxsplit=1)
    body_text = split[0]
    answers, explanations, section_answers = (
        _parse_md_answer_tail(split[1]) if len(split) > 1 else ({}, {}, {})
    )

    sections = []
    cur_head = ""
    cur_lines = []
    in_fence = False
    for raw in body_text.splitlines():
        s = raw.strip()
        if s.startswith("```"):
            in_fence = not in_fence
            cur_lines.append(raw)
            continue
        if not in_fence:
            m = MD_H2.match(raw)
            if m:
                if cur_head:
                    sections.append((cur_head, cur_lines))
                cur_head = m[1].strip()
                cur_lines = []
                continue
        cur_lines.append(raw)
    if cur_head:
        sections.append((cur_head, cur_lines))

    if not sections:
        return None

    result = []
    for head, lines in sections:
        num, word = _section_key(head)
        sec_kind = SECTION_KINDS.get(word, "")
        chapter = head[:80]

        sub_qs = []
        cur_q = None
        in_fence = False
        for raw in lines:
            s = raw.strip()
            if s.startswith("```"):
                in_fence = not in_fence
                if cur_q is not None:
                    cur_q["lines"].append(raw)
                continue
            if not in_fence:
                m = MD_H3_Q.match(raw)
                if m:
                    if cur_q is not None:
                        sub_qs.append(cur_q)
                    cur_q = {
                        "n": m[1],
                        "lines": [m[2]] if m[2].strip() else [],
                    }
                    continue
            if cur_q is not None:
                cur_q["lines"].append(raw)
        if cur_q is not None:
            sub_qs.append(cur_q)

        if sub_qs:
            for item in sub_qs:
                stem, opts, inline_ans, note = _split_md_question(item["lines"])
                if not stem:
                    continue
                exp = explanations.get(item["n"], "")
                if note:
                    exp = (exp + "\n" + note).strip() if exp else note
                result.append(
                    make(
                        stem,
                        opts,
                        inline_ans or answers.get(item["n"], ""),
                        chapter,
                        sec_kind,
                        exp,
                    )
                )
        else:
            body_lines = [ln for ln in lines if ln.strip() != "---"]
            stem = "\n".join(body_lines).strip()
            if not stem:
                continue
            ans = section_answers.get(word) or section_answers.get(num, "")
            result.append(
                make(
                    stem,
                    [],
                    ans,
                    chapter,
                    sec_kind or "简答题",
                    "",
                )
            )
    return result or None


def parse(text):
    if re.search(r"(?m)^\s*##\s+", text) and (
        MD_ANSWER_HEADING.search(text)
        or re.search(r"(?m)^\s*###\s+(?:第\s*)?\d+\s*(?:题|[.、．])", text)
    ):
        parsed = _parse_markdown_exam(text)
        if parsed:
            return parsed
    tail = re.split(
        r"(?m)^\s*(?:完整)?(?:参考答案|答案汇总|答案与解析|参考答案与解析|答案)\s*[:：]?\s*(?=\d+\s*[.、．:：]|\n\s*(?:题号|\||[一二三四五六七八九十]+[、.．]|\d+\s*(?:[.、．:：]|\s+[A-H])))",
        text,
        maxsplit=1,
    )
    answers = {}
    if len(tail) > 1:
        tail_body = tail[1]
        for line in tail_body.splitlines():
            s = line.strip()
            if s.startswith("|") and not MD_TABLE_SEP.match(s):
                cells = [c.strip() for c in s.strip("|").split("|")]
                if len(cells) >= 2 and len(cells) % 2 == 0:
                    for idx in range(0, len(cells), 2):
                        k = _clean_md_cell(cells[idx])
                        v = _clean_md_cell(cells[idx + 1])
                        if k.isdigit() and v:
                            answers[k] = v
        for k, v in re.findall(
            r"(\d+)\s*[.、．:：]\s*(.*?)(?=\s*\d+\s*[.、．:：]|\n|$)", tail_body
        ):
            answers.setdefault(k, v.strip())
        if not answers:
            for k, v in re.findall(
                r"(?m)(?:^|\s)(\d{1,4})\s+([A-H]{1,4}|正确|错误|对|错)(?=\s|$)",
                tail_body,
            ):
                answers.setdefault(k, v.strip())
    chapter = ""
    kind = ""
    preamble = []
    blocks = []
    current = None
    headed = False

    def close():
        nonlocal current
        if current is not None:
            blocks.append(current)
            current = None

    in_fence = False
    for raw in tail[0].strip().splitlines():
        line = raw.rstrip()
        stripped = line.strip()
        if stripped.startswith("```"):
            in_fence = not in_fence
            if current is not None:
                current["lines"].append(line)
            else:
                preamble.append(line)
            continue
        if in_fence:
            if current is not None:
                current["lines"].append(line)
            else:
                preamble.append(line)
            continue
        if not stripped:
            if current is not None:
                current["lines"].append("")
            continue
        match = SECTION_HEADING.match(line)
        if match:
            close()
            chapter = stripped[:80]
            kind = SECTION_KINDS[match[1]]
            headed = True
            continue
        if PART_HEADING.match(line):
            close()
            chapter = stripped[:80]
            kind = ""
            headed = True
            for word in sorted(SECTION_KINDS, key=len, reverse=True):
                if word in stripped:
                    kind = SECTION_KINDS[word]
                    break
            continue
        if CHAPTER_HEADING.match(line):
            close()
            chapter = stripped[:80]
            kind = ""
            headed = True
            continue
        match = QUESTION_START.match(line)
        if match:
            if not headed and not chapter and preamble:
                chapter = preamble[-1][:80]
            close()
            current = {
                "n": match[1],
                "lines": [line[match.end() :]],
                "chapter": chapter,
                "kind": kind,
            }
            continue
        if current is not None:
            current["lines"].append(line)
        else:
            preamble.append(stripped)
    close()
    if not blocks and preamble:
        blocks.append({"n": "1", "lines": preamble, "chapter": chapter, "kind": kind})

    result = []
    for item in blocks:
        b = "\n".join(item["lines"]).strip()
        detail = re.split(
            r"(?m)(?:^|[\s。；;，,])(?:答案解析|解析|详解)\s*[:：]", b, maxsplit=1
        )
        pair = re.split(
            r"(?m)(?:^|[\s。；;，,])(?:参考|正确)?答案\s*[:：]",
            detail[0],
            maxsplit=1,
        )
        answer = pair[1].strip() if len(pair) > 1 else answers.get(item["n"], "")
        explanation = detail[1].strip() if len(detail) > 1 else ""
        if not answer and explanation:
            found = re.search(
                r"(?:^|[\s。；;，,])(?:参考|正确)?答案\s*[:：]\s*([^\n]+)$",
                explanation,
            )
            if found:
                answer = found[1].strip()
        chunks = re.split(r"(?:^|\s)(?:[-*•·▪●○]\s*)?[A-H][.、．)）:：]\s*", pair[0])
        stem = chunks[0].strip()
        m = re.match(r"^[【\[(（](" + "|".join(KINDS) + r")[】\])）]\s*", stem)
        result.append(
            make(
                stem[m.end() :] if m else stem,
                [x.strip() for x in chunks[1:]],
                answer,
                item["chapter"],
                m[1] if m else item["kind"],
                explanation,
            )
        )
    return result


def from_items(items):
    if not isinstance(items, list):
        raise InvalidQuestions("JSON 需为题目数组，或含 questions 字段的对象")
    result = []
    for i, item in enumerate(items, 1):
        if not isinstance(item, dict):
            raise InvalidQuestions(f"第 {i} 题：格式不正确，应为题目对象")
        try:
            result.append(Question(**item).model_dump())
        except ValidationError as error:
            first = error.errors()[0] if error.errors() else {}
            message = str(first.get("msg", "")).removeprefix("Value error, ").strip()
            stem = str(item.get("stem", "")).strip().replace("\n", " ")[:24]
            where = f"第 {i} 题" + (f"「{stem}…」" if stem else "")
            raise InvalidQuestions(f"{where}：{message or '格式不正确'}") from error
        except (TypeError, ValueError) as error:
            raise InvalidQuestions(f"第 {i} 题：{error}") from error
    return result
