import json
import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

scratch = tempfile.TemporaryDirectory()
os.environ.update(
    DATA_DIR=scratch.name,
    INVITE_CODE="",
    AI_KEY="",
    COOKIE_SECURE="0",
)
from backend import main
from backend.questions import InvalidQuestions, Question, parse


class ImportTests(unittest.TestCase):
    def setUp(self):
        self.c = TestClient(main.app, headers={"x-study": "1"})
        self.c.get("/api/home")

    def upload(self, name, data, query=""):
        return self.c.post("/api/import" + query, files={"file": (name, data)})

    def test_normalization(self):
        q = Question(
            stem="1+1=?",
            kind="单项选择题",
            options=["A. 1", "B. 2", "C. 3", "D. 4"],
            answer="B。",
        )
        self.assertEqual(
            (q.kind, q.options, q.answer),
            ("单选题", ["1", "2", "3", "4"], "B"),
        )
        q = Question(stem="命题", kind="判断", answer="✓")
        self.assertEqual(
            (q.kind, q.options, q.answer), ("判断题", ["正确", "错误"], "A")
        )
        self.assertEqual(
            Question(stem="命题", kind="判断题", answer="错误。").answer, "B"
        )
        q = Question(
            stem="多选",
            kind="多项选择题",
            options=["（A）甲", "B、乙", "C：丙"],
            answer="a、c",
        )
        self.assertEqual(
            (q.kind, q.options, q.answer), ("多选题", ["甲", "乙", "丙"], "AC")
        )
        self.assertEqual(Question(stem="填", kind="填空题", answer="2。").answer, "2")

    def test_parse_sections_and_answers(self):
        qs = parse(
            "第一部分：基础题\n一．选择题\n1. 极限值？\nA. 1\nB. 2\nC. 3\nD. 4\n答案：B。\n"
            "二．判断题\n1. 连续一定可导。（　）\n解析：连续不一定可导。答案：×。\n"
            "三．填空题\n1. 计算 1+1=___。\n答案：2。"
        )
        self.assertEqual(
            [q["chapter"] for q in qs],
            ["一．选择题", "二．判断题", "三．填空题"],
        )
        self.assertEqual([q["kind"] for q in qs], ["单选题", "判断题", "填空题"])
        self.assertEqual([q["answer"] for q in qs], ["B", "B", "2"])
        self.assertEqual(qs[0]["options"], ["1", "2", "3", "4"])
        self.assertEqual(qs[1]["options"], ["正确", "错误"])
        self.assertIn("连续不一定可导", qs[1]["explanation"])

    def test_parse_section_kinds_for_unanswered_papers(self):
        qs = parse(
            "单项选择题(共20小题，每小题2分,共40分)\n"
            "2、在类的继承关系中，需要遵循以下哪个继承原则（）\n"
            "A、多重     B、单一     C、双重      D、不能继承\n"
            "3、阅读下面代码：\n"
            " public class Test {\n"
            "  int x = 1;\n"
            " }\n"
            "程序的运行结果是（）\n"
            "A、3    B、4     C、5      D、 6\n"
            "多项选择题(共4小题，每小题3分,共12分)\n"
            "1、下列关于main方法的描述中，正确的是（    ）\n"
            "A、在Java程序中，必须要有main方法\n"
            "B、main方法可以保证Java程序独立运行\n"
            "C、一个Java程序的主方法是main方法\n"
            "D、一个Java程序不一定要有main方法\n"
            "三、判断题（每题1分，共10分，对的打勾✔，错的打叉×）\n"
            "2、javac.exe命令文件存放在JDK安装目录的lib目录下。（）\n"
            "4、while、do…while、for循环语句都可以进行嵌套，并且它们之间也可以互相嵌套。(  )\n"
            "四、填空题（每空2分，共10分）\n"
            "1、在类中定义的【            】用于描述对象的行为。\n"
            "五、简答题（共2小题，每题5分，共10分）：\n"
            "1、简述重写和重载的区别。（5分）\n"
            "参考答案:\n"
            "重载：\n"
            "发生在同一个类中\n"
            "六、程序题（第1题5分、第2题3分、第3题10分）\n"
            "1、编写Java程序。（5分）\n"
            "参考答案：\n"
            "public class A {}\n"
        )
        self.assertEqual(
            [q["kind"] for q in qs],
            [
                "单选题",
                "单选题",
                "多选题",
                "判断题",
                "判断题",
                "填空题",
                "简答题",
                "编程题",
            ],
        )
        self.assertEqual(
            [q["chapter"] for q in qs],
            [
                "单项选择题(共20小题，每小题2分,共40分)",
                "单项选择题(共20小题，每小题2分,共40分)",
                "多项选择题(共4小题，每小题3分,共12分)",
                "三、判断题（每题1分，共10分，对的打勾✔，错的打叉×）",
                "三、判断题（每题1分，共10分，对的打勾✔，错的打叉×）",
                "四、填空题（每空2分，共10分）",
                "五、简答题（共2小题，每题5分，共10分）：",
                "六、程序题（第1题5分、第2题3分、第3题10分）",
            ],
        )
        self.assertEqual(qs[0]["options"], ["多重", "单一", "双重", "不能继承"])
        self.assertEqual(qs[1]["options"], ["3", "4", "5", "6"])
        self.assertEqual(qs[2]["options"][0], "在Java程序中，必须要有main方法")
        self.assertEqual(qs[3]["options"], ["正确", "错误"])
        self.assertEqual(qs[5]["options"], [])
        self.assertTrue(all(q["answer"] == "" for q in qs[:6]))
        self.assertTrue(all(q["source"] == "待补充" for q in qs[:6]))
        self.assertEqual(qs[6]["answer"], "重载：\n发生在同一个类中")
        self.assertNotIn("六、程序题", qs[6]["answer"])
        self.assertEqual(qs[7]["answer"], "public class A {}")

    def test_parse_section_aliases_and_inference(self):
        self.assertEqual(Question(stem="写出程序", kind="程序题").kind, "编程题")
        qs = parse(
            "一、选择题\n1. 多选正确项？\nA. 甲\nB. 乙\nC. 丙\n答案：AC\n"
            "（二）判断题\n1. 命题一。\n答案：不正确。\n"
            "2. 命题二。\n答案：√\n"
        )
        self.assertEqual([q["kind"] for q in qs], ["多选题", "判断题", "判断题"])
        self.assertEqual([q["answer"] for q in qs], ["AC", "B", "A"])
        qs = parse("在类中定义的【      】用于描述行为。")
        self.assertEqual(qs[0]["kind"], "填空题")

    def test_missing_options_is_explained(self):
        with self.assertRaisesRegex(InvalidQuestions, "AI 识别"):
            parse("1. 下列函数极限中，（　）的值不为 0。\n解答过程……\n答案：A。")
        r = self.upload(
            "q.txt",
            "1. 下列函数极限中，（　）的值不为 0。\n解答过程……\n答案：A。".encode(),
        )
        self.assertEqual(r.status_code, 422)
        self.assertIn("AI 识别", r.json()["detail"])

    def test_json_import_cleans_ai_output_and_reports_item(self):
        rows = [
            {
                "stem": "1+1=?",
                "kind": "单选题",
                "options": ["A. 1", "B. 2"],
                "answer": "B。",
                "source": "AI 生成",
            }
        ]
        r = self.upload("parse.json", json.dumps(rows).encode())
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()[0]["options"], ["1", "2"])
        self.assertEqual(r.json()[0]["answer"], "B")
        self.assertEqual(r.json()[0]["source"], "AI 生成")
        r = self.upload("parse.json", json.dumps({"questions": rows}).encode())
        self.assertEqual(r.status_code, 200)
        bad = rows + [{"stem": "缺选项", "kind": "单选题", "answer": "A"}]
        r = self.upload("parse.json", json.dumps(bad).encode())
        self.assertEqual(r.status_code, 422)
        self.assertIn("第 2 题", r.json()["detail"])
        self.assertIn("选项不足", r.json()["detail"])

    def test_ai_text_export_uses_layout_and_allows_long_documents(self):
        seen = {}

        def fake(name, raw, layout=False):
            seen["layout"] = layout
            return "题目文字" * 10000 if layout else "1. 题目\n答案：略"

        with patch.object(main, "extract", fake):
            r = self.upload("q.pdf", b"%PDF-fake", "?raw_text=true")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(seen["layout"])
        self.assertEqual(len(r.json()["text"]), 40000)
        with patch.object(main, "extract", fake):
            r = self.upload("q.pdf", b"%PDF-fake")
        self.assertEqual(r.status_code, 200)
        self.assertFalse(seen["layout"])
        with patch.object(main, "extract", lambda n, r, layout=False: "字" * 300001):
            r = self.upload("q.pdf", b"%PDF-fake", "?raw_text=true")
        self.assertEqual(r.status_code, 400)
        self.assertIn("30 万", r.json()["detail"])

    def test_parse_prompt_completes_options(self):
        cfg = dict(
            key="dummy-test-key", model="model", base="https://api.openai.com/v1"
        )
        self.assertTrue(self.c.post("/api/config", json=cfg).is_success)
        captured = {}

        def answer(request):
            captured["body"] = json.loads(request.content)
            return main.httpx.Response(
                200,
                text='data: {"choices":[{"delta":{"content":"[]"}}]}\n\ndata: [DONE]\n\n',
            )

        transport = main.httpx.MockTransport(answer)
        constructor = main.httpx.AsyncClient
        with patch.object(
            main.httpx,
            "AsyncClient",
            side_effect=lambda **k: constructor(transport=transport, **k),
        ):
            r = self.c.post("/api/ai/parse", json={"text": "1. 题目"})
        self.assertEqual(r.status_code, 200)
        prompt = captured["body"]["messages"][0]["content"]
        self.assertIn("JSON 数组", prompt)
        self.assertIn("补全 4 个", prompt)
        self.assertIn("AI 生成", prompt)
        self.assertIn("程序题归为编程题", prompt)
        self.assertIn("缺少答案时 answer 留空", prompt)
        self.assertIn("data:", r.text)

    def test_parse_markdown_exam_with_table_answers_and_big_sections(self):
        from backend.questions import parse

        md = """# 示例模拟试卷

## 一、单选题

### 第 1 题

下列代码输出是什么？

```c
int a = 1;
printf("%d", a + 1);
```

- A. `1`
- B. `2`
- C. `3`
- D. `4`

### 第 2 题

数组 `int a[2][3];` 第 4 个元素是______。

- A. `a[0][2]`
- B. `a[1][0]`
- C. `a[1][1]`
- D. `a[1][2]`

---

## 二、操作题

1. 新建目录 `demo`；
2. 复制 `a.txt` 到 `demo`。

---

## 三、改错题

修正下面程序中的错误。

```c
int x = 0;
scanf("%d", x); /*$ERROR$*/
```

---

## 四、编程题

求 1 到 10 的和。

---

## 完整参考答案与解析

### 一、单选题答案

| 题号 | 答案 | 题号 | 答案 |
| :---: | :---: | :---: | :---: |
| 1 | B | 2 | **B\\*** |

> **\\* 第 2 题勘误解析**：按行优先存储，第 4 个元素为 `a[1][0]`。

### 二、操作题参考步骤

1. 进入目录新建 `demo`；
2. 复制 `a.txt`。

### 三、改错题参考答案

将 `scanf("%d", x);` 改为 `scanf("%d", &x);`。

### 四、编程题参考答案

```c
int sum = 55;
```
"""
        qs = parse(md)
        self.assertEqual(len(qs), 5)
        self.assertEqual(qs[0]["kind"], "单选题")
        self.assertEqual(qs[0]["answer"], "B")
        self.assertEqual(len(qs[0]["options"]), 4)
        self.assertEqual(qs[1]["answer"], "B")
        self.assertIn("行优先", qs[1]["explanation"])
        self.assertEqual(qs[2]["kind"], "应用题")
        self.assertIn("demo", qs[2]["answer"])
        self.assertEqual(qs[3]["kind"], "编程题")
        self.assertIn("&x", qs[3]["answer"])
        self.assertEqual(qs[4]["kind"], "编程题")
        self.assertIn("sum = 55", qs[4]["answer"])

    def test_docx_table_answers_and_pdf_whitespace_table(self):
        import io
        from zipfile import ZipFile

        from backend.questions import extract, parse

        xml = """<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>一、单选题</w:t></w:r></w:p>
    <w:p><w:r><w:t>1. 测试题目一</w:t></w:r></w:p>
    <w:p><w:r><w:t>- A. 选项一</w:t></w:r></w:p>
    <w:p><w:r><w:t>- B. 选项二</w:t></w:r></w:p>
    <w:p><w:r><w:t>2. 测试题目二</w:t></w:r></w:p>
    <w:p><w:r><w:t>• A. 选项甲</w:t></w:r></w:p>
    <w:p><w:r><w:t>• B. 选项乙</w:t></w:r></w:p>
    <w:p><w:r><w:t>参考答案</w:t></w:r></w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>题号</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>答案</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>题号</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>答案</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>"""
        buf = io.BytesIO()
        with ZipFile(buf, "w") as z:
            z.writestr("word/document.xml", xml)
        extracted = extract("exam.docx", buf.getvalue())
        qs = parse(extracted)
        self.assertEqual([q["answer"] for q in qs], ["B", "A"])
        self.assertEqual(qs[0]["options"], ["选项一", "选项二"])

        pdf_like = """一、单选题
1. 指针变量存储的是？
• A. 值
• B. 地址
2. 字符常量占用字节？
• A. 1
• B. 4

参考答案
题号 答案 题号 答案
1  B  2  A
"""
        qs2 = parse(pdf_like)
        self.assertEqual([q["answer"] for q in qs2], ["B", "A"])

    def test_paper_label_detection_and_import_prefix(self):
        from backend.questions import apply_paper_prefix, detect_paper_label

        self.assertEqual(
            detect_paper_label("# C 语言程序设计模拟考试（试卷一 · 校对完整版）\n", ""),
            "试卷一",
        )
        self.assertEqual(
            detect_paper_label("", "2025期末卷-校对版.md"),
            "2025期末卷",
        )
        qs = [{"chapter": "一、单选题"}, {"chapter": "试卷一 / 二、操作题"}]
        apply_paper_prefix(qs, "试卷一")
        self.assertEqual(
            [q["chapter"] for q in qs],
            ["试卷一 / 一、单选题", "试卷一 / 二、操作题"],
        )
        # Verify /api/import?no_paper=true skips filename/title paper prefix
        raw = b"1. 1+1=?\nA. 2\nB. 3\n\xe7\xad\x94\xe6\xa1\x88\xef\xbc\x9aA\n"
        with_prefix = self.c.post(
            "/api/import", files={"file": ("试卷一-练习.txt", raw)}
        )
        self.assertTrue(with_prefix.is_success)
        self.assertIn(" / ", with_prefix.json()[0]["chapter"])
        without_prefix = self.c.post(
            "/api/import?no_paper=true", files={"file": ("试卷一-练习.txt", raw)}
        )
        self.assertTrue(without_prefix.is_success)
        self.assertNotIn(" / ", without_prefix.json()[0]["chapter"])

    def test_markdown_inline_bold_answers_and_placeholders(self):
        md = """# 补充题汇总

## 单选题

### 1. 微型计算机的发展是以______技术为特征标志。

来源：随机卷第1题

- A. `操作系统`
- B. `微处理器`
- C. `磁盘`
- D. `软件`

**答案：B**

注：这是补充说明。

## 改错题

### 1. 素数统计

```c
int main() { return 0; }
```

**标准答案：暂未收录。**
"""
        qs = parse(md)
        self.assertEqual(len(qs), 2)
        self.assertEqual(qs[0]["kind"], "单选题")
        self.assertEqual(qs[0]["answer"], "B")
        self.assertEqual(qs[0]["options"][3], "`软件`")
        self.assertIn("补充说明", qs[0]["explanation"])
        self.assertEqual(qs[1]["kind"], "编程题")
        self.assertEqual(qs[1]["answer"], "")
        self.assertNotIn("暂未收录", qs[1]["stem"])
        self.assertIn("```c", qs[1]["stem"])
