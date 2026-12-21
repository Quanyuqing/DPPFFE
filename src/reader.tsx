import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Printer,
  Star,
  Play,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Check,
  X,
} from "lucide-react";
import {
  useHome,
  change,
  go,
  start,
  build,
  record,
  coursePapers,
  matchPaper,
  type Full,
  type Q,
} from "./store";
import { Button, Empty, Wait, useFull } from "./common";
import { Rich } from "./tutor";

const ABC = "ABCDEFGH";

function stripPaper(chapter: string) {
  const idx = chapter.indexOf(" / ");
  return idx > 0 ? chapter.slice(idx + 3) : chapter;
}

type LocalAnswer = {
  draft: string;
  done: boolean;
  ok?: boolean;
  shown?: boolean;
};

export default function Reader({
  id,
  initialPaper = "",
}: {
  id?: string;
  initialPaper?: string;
}) {
  const { course, error } = useFull(id || "");
  if (!course) return <Wait error={error} />;
  return <ReaderBody c={course} initialPaper={initialPaper} />;
}

function ReaderBody({ c, initialPaper }: { c: Full; initialPaper: string }) {
  const { state: s } = useHome();
  const papers = useMemo(() => coursePapers(c), [c]);
  const [paper, setPaper] = useState(
    initialPaper && papers.includes(initialPaper) ? initialPaper : "",
  );
  const [chapter, setChapter] = useState("");
  const [query, setQuery] = useState("");
  // false = 边浏览边做题（默认隐藏未做题答案），true = 背题通读（全部显示答案）
  const [showAns, setShowAns] = useState(false);
  const [answers, setAnswers] = useState<Record<string, LocalAnswer>>({});

  const scoped = useMemo(
    () =>
      paper
        ? c.questions.filter((q) => matchPaper(q.chapter, paper))
        : c.questions,
    [c.questions, paper],
  );
  const chapters = useMemo(
    () => [...new Set(scoped.map((q) => q.chapter))],
    [scoped],
  );
  const activeChapter = chapters.includes(chapter) ? chapter : "";
  const filtered = useMemo(() => {
    const kw = query.trim().toLowerCase();
    return scoped.filter((q) => {
      if (activeChapter && q.chapter !== activeChapter) return false;
      if (!kw) return true;
      return (
        q.stem +
        " " +
        q.options.join(" ") +
        " " +
        q.answer +
        " " +
        q.explanation +
        " " +
        q.chapter
      )
        .toLowerCase()
        .includes(kw);
    });
  }, [scoped, activeChapter, query]);

  const sections = useMemo(() => {
    const list: { title: string; items: { q: Q; num: number }[] }[] = [];
    let num = 0;
    for (const q of filtered) {
      num++;
      const title = paper ? stripPaper(q.chapter) : q.chapter;
      const last = list[list.length - 1];
      if (last && last.title === title) {
        last.items.push({ q, num });
      } else {
        list.push({ title, items: [{ q, num }] });
      }
    }
    return list;
  }, [filtered, paper]);

  const doneCount = filtered.filter((q) => answers[q.id]?.done).length;
  const rightCount = filtered.filter((q) => answers[q.id]?.ok === true).length;
  const wrongCount = filtered.filter((q) => answers[q.id]?.ok === false).length;

  function gradeChoice(q: Q, draft: string): boolean | undefined {
    const target = (q.answer || "").toUpperCase().replace(/[^A-H]/g, "");
    if (!target) return undefined;
    const picked = draft.toUpperCase().replace(/[^A-H]/g, "");
    return [...picked].sort().join("") === [...target].sort().join("");
  }

  function submitChoice(q: Q, draft: string) {
    const ok = gradeChoice(q, draft);
    setAnswers((prev) => ({
      ...prev,
      [q.id]: { draft, done: true, ok, shown: true },
    }));
    if (ok !== undefined) {
      change(record(s, [[q.id, ok]]));
    }
  }

  function pickOption(q: Q, letter: string) {
    const cur = answers[q.id];
    if (cur?.done || showAns) return;
    if (q.kind === "多选题") {
      const prevDraft = cur?.draft || "";
      const nextDraft = prevDraft.includes(letter)
        ? prevDraft.replace(letter, "")
        : [...(prevDraft + letter)].sort().join("");
      setAnswers((prev) => ({
        ...prev,
        [q.id]: { draft: nextDraft, done: false, shown: cur?.shown },
      }));
    } else {
      submitChoice(q, letter);
    }
  }

  function selfGrade(q: Q, ok: boolean) {
    setAnswers((prev) => ({
      ...prev,
      [q.id]: { draft: prev[q.id]?.draft || "", done: true, ok, shown: true },
    }));
    change(record(s, [[q.id, ok]]));
  }

  function resetOne(qid: string) {
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[qid];
      return next;
    });
  }

  function startFrom(q: Q) {
    const ids = filtered.map((item) => item.id);
    const pos = Math.max(0, ids.indexOf(q.id));
    const r = build(c, paper ? `顺序 · ${paper}` : "顺序", ids);
    r.pos = pos;
    start(c, r);
  }

  function toggleFav(qid: string) {
    const fav = s.favs.includes(qid);
    change({
      favs: fav ? s.favs.filter((k) => k !== qid) : [...s.favs, qid],
    });
  }

  return (
    <div className="readerPage">
      <div className="readerBar noPrint">
        <div className="row wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => go("setup/" + c.id)}
          >
            <ArrowLeft />
            返回课程
          </Button>
          <strong className="truncate">
            {c.name}
            {paper ? ` · ${paper}` : ""}
          </strong>
          <small className="muted">
            共 {filtered.length} 题
            {doneCount > 0
              ? ` · 已做 ${doneCount}（对 ${rightCount} / 错 ${wrongCount}）`
              : ""}
          </small>
        </div>
        <div className="row wrap">
          {doneCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAnswers({})}
              title="清空本页临时作答状态（不影响历史学习统计）"
            >
              <RotateCcw />
              重做本页
            </Button>
          )}
          <Button
            variant={showAns ? "default" : "outline"}
            size="sm"
            onClick={() => setShowAns((v) => !v)}
          >
            {showAns ? <Eye /> : <EyeOff />}
            {showAns ? "背题模式（显示答案）" : "做题模式（点选即判）"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer />
            打印 / PDF
          </Button>
        </div>
      </div>

      <div className="readerFilters noPrint">
        {papers.length > 0 && (
          <select
            aria-label="选择套卷或分组"
            value={paper}
            onChange={(e) => {
              setPaper(e.target.value);
              setChapter("");
            }}
          >
            <option value="">全部题目（{c.questions.length} 题）</option>
            {papers.map((p) => (
              <option key={p} value={p}>
                {p}（
                {c.questions.filter((q) => matchPaper(q.chapter, p)).length}{" "}
                题）
              </option>
            ))}
          </select>
        )}
        {chapters.length > 1 && (
          <select
            aria-label="选择章节"
            value={activeChapter}
            onChange={(e) => setChapter(e.target.value)}
          >
            <option value="">全部章节</option>
            {chapters.map((ch) => (
              <option key={ch} value={ch}>
                {paper ? stripPaper(ch) : ch}
              </option>
            ))}
          </select>
        )}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索题目关键词…"
        />
      </div>

      <article className="readerDoc">
        <header className="readerDocHead">
          <h1>
            {c.name}
            {paper ? ` · ${paper}` : ""}
          </h1>
          <p className="muted">
            {c.description ? `${c.description} · ` : ""}共 {filtered.length} 题
            {showAns
              ? "（背题模式：含参考答案与解析）"
              : "（做题模式：直接点击选项即可作答判分，进度自动同步错题本）"}
          </p>
        </header>

        {!sections.length ? (
          <Empty>没有匹配的题目，清空搜索词或切换分组试试。</Empty>
        ) : (
          sections.map((sec, si) => (
            <section key={`${sec.title}-${si}`} className="readerSection">
              <h2 className="readerSecTitle">{sec.title}</h2>
              {sec.items.map(({ q, num }) => {
                const fav = s.favs.includes(q.id);
                const cur = answers[q.id];
                const ansVisible = showAns || !!cur?.shown || !!cur?.done;
                const ansSet = new Set(
                  (q.answer || "").toUpperCase().replace(/[^A-H]/g, ""),
                );
                const pickedSet = new Set((cur?.draft || "").split(""));
                const interactive = !showAns && !cur?.done;

                return (
                  <div key={q.id} className="readerQ">
                    <div className="readerQHead">
                      <div className="row wrap">
                        <span className="readerNum">{num}.</span>
                        <span className="tag">{q.kind}</span>
                        {cur?.done && cur.ok === true && (
                          <span className="readerBadge ok">
                            <Check size={12} /> 答对
                          </span>
                        )}
                        {cur?.done && cur.ok === false && (
                          <span className="readerBadge no">
                            <X size={12} /> 答错
                          </span>
                        )}
                      </div>
                      <div className="row noPrint">
                        {cur?.done && (
                          <button
                            type="button"
                            className="readerMiniBtn"
                            title="清空本题作答并重做"
                            onClick={() => resetOne(q.id)}
                          >
                            <RotateCcw size={12} />
                            重做
                          </button>
                        )}
                        <button
                          type="button"
                          className={`icon ${fav ? "on" : ""}`}
                          title={fav ? "取消收藏" : "收藏"}
                          onClick={() => toggleFav(q.id)}
                        >
                          <Star />
                        </button>
                        <button
                          type="button"
                          className="readerMiniBtn"
                          title="从本题切入单题刷题模式"
                          onClick={() => startFrom(q)}
                        >
                          <Play size={12} />
                          单题刷
                        </button>
                      </div>
                    </div>

                    <div className="readerStem">
                      <Rich text={q.stem} />
                    </div>

                    {q.options.length > 0 && (
                      <ol className="readerOpts">
                        {q.options.map((opt, idx) => {
                          const letter = ABC[idx] || String(idx + 1);
                          const isPicked = pickedSet.has(letter);
                          const isRight = ansVisible && ansSet.has(letter);
                          const isWrongPick =
                            cur?.done && isPicked && !ansSet.has(letter);
                          const cls = [
                            "readerOpt",
                            interactive ? "clickable" : "",
                            isRight ? "right" : "",
                            isWrongPick ? "wrong" : "",
                            !cur?.done && isPicked ? "picked" : "",
                          ]
                            .filter(Boolean)
                            .join(" ");
                          return (
                            <li
                              key={idx}
                              className={cls}
                              role={interactive ? "button" : undefined}
                              tabIndex={interactive ? 0 : undefined}
                              onClick={() => pickOption(q, letter)}
                              onKeyDown={(e) => {
                                if (
                                  interactive &&
                                  (e.key === "Enter" || e.key === " ")
                                ) {
                                  e.preventDefault();
                                  pickOption(q, letter);
                                }
                              }}
                            >
                              <span className="readerOptKey">{letter}.</span>
                              <div className="min-w-0 flex-1">
                                <Rich text={opt} />
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}

                    {interactive &&
                      q.kind === "多选题" &&
                      q.options.length > 0 && (
                        <div className="mt-2 noPrint">
                          <Button
                            size="sm"
                            disabled={!cur?.draft}
                            onClick={() => submitChoice(q, cur?.draft || "")}
                          >
                            提交本题{cur?.draft ? `（已选 ${cur.draft}）` : ""}
                          </Button>
                        </div>
                      )}

                    {ansVisible ? (
                      <div className="readerAns">
                        <div className="row wrap justify-between">
                          <strong>
                            答案：{q.answer ? q.answer : "待补充"}
                          </strong>
                          {!showAns && !cur?.done && (
                            <button
                              type="button"
                              className="readerMiniBtn noPrint"
                              onClick={() =>
                                setAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: {
                                    draft: prev[q.id]?.draft || "",
                                    done: false,
                                    shown: false,
                                  },
                                }))
                              }
                            >
                              <ChevronUp size={13} />
                              收起
                            </button>
                          )}
                        </div>
                        {q.explanation && (
                          <div className="readerExp">
                            <Rich text={q.explanation} />
                          </div>
                        )}
                        {!showAns && !cur?.done && !q.options.length && (
                          <div className="row wrap mt-3 noPrint">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => selfGrade(q, false)}
                            >
                              没掌握（记入错题）
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => selfGrade(q, true)}
                            >
                              掌握了
                            </Button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mt-2 noPrint">
                        <button
                          type="button"
                          className="readerMiniBtn"
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: {
                                draft: prev[q.id]?.draft || "",
                                done: false,
                                shown: true,
                              },
                            }))
                          }
                        >
                          <ChevronDown size={13} />
                          查看答案与解析
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          ))
        )}
      </article>
    </div>
  );
}
