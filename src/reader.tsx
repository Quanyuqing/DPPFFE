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
} from "lucide-react";
import {
  useHome,
  change,
  go,
  start,
  build,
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
  const [showAns, setShowAns] = useState(true);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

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
          <small className="muted">共 {filtered.length} 题</small>
        </div>
        <div className="row wrap">
          <Button
            variant={showAns ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setShowAns((v) => !v);
              setRevealed({});
            }}
          >
            {showAns ? <Eye /> : <EyeOff />}
            {showAns ? "答案已显示" : "已隐藏答案"}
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
            {showAns ? "（含参考答案与解析）" : "（纯卷面模式）"}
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
                const ansVisible = showAns || !!revealed[q.id];
                const ansSet = new Set(
                  (q.answer || "").toUpperCase().replace(/[^A-H]/g, ""),
                );
                return (
                  <div key={q.id} className="readerQ">
                    <div className="readerQHead">
                      <div className="row">
                        <span className="readerNum">{num}.</span>
                        <span className="tag">{q.kind}</span>
                      </div>
                      <div className="row noPrint">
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
                          title="从本题开始刷题"
                          onClick={() => startFrom(q)}
                        >
                          <Play size={12} />
                          从此题刷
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
                          const isRight = ansVisible && ansSet.has(letter);
                          return (
                            <li
                              key={idx}
                              className={
                                isRight ? "readerOpt right" : "readerOpt"
                              }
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

                    {ansVisible ? (
                      <div className="readerAns">
                        <div className="row wrap justify-between">
                          <strong>
                            答案：{q.answer ? q.answer : "待补充"}
                          </strong>
                          {!showAns && (
                            <button
                              type="button"
                              className="readerMiniBtn noPrint"
                              onClick={() =>
                                setRevealed((prev) => ({
                                  ...prev,
                                  [q.id]: false,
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
                      </div>
                    ) : (
                      <div className="mt-2 noPrint">
                        <button
                          type="button"
                          className="readerMiniBtn"
                          onClick={() =>
                            setRevealed((prev) => ({ ...prev, [q.id]: true }))
                          }
                        >
                          <ChevronDown size={13} />
                          查看本题答案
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
