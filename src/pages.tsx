import { useState } from "react";
import { PasswordChange } from "./members";
import { useForm } from "react-hook-form";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
} from "./components/ui/form";
import { Input } from "./components/ui/input";
import {
  ArrowRight,
  Settings2,
  Copy,
  CalendarDays,
  BookOpen,
  Share2,
  ChevronRight,
  ChevronDown,
  Sun,
  Moon,
  Search,
  X,
} from "lucide-react";
import {
  APP_VERSION,
  api,
  notify,
  refresh,
  go,
  change,
  today,
  pct,
  stat,
  chapterStats,
  LOOSE_PAPER,
  coursePapers,
  matchPaper,
  paperStat,
  startPaper,
  streak,
  build,
  start,
  shuffle,
  useHome,
  stream,
  flush,
  type Course,
} from "./store";
import { Button, Tabs, Empty, Line, Share, RouteButton } from "./common";
import { TrendBlock } from "./home";
import { Subject } from "./art";
export function Setup({
  id,
  exam = false,
  initialPaper = "",
}: {
  id: string;
  exam?: boolean;
  initialPaper?: string;
}) {
  const { courses, state: s } = useHome(),
    [which, W] = useState(id || s.last || courses[0]?.id);
  const c = courses.find((x) => x.id === which) || courses[0];
  if (!c)
    return (
      <Empty>
        请先加入课程。<Button onClick={() => go("courses")}>我的课程</Button>
      </Empty>
    );
  return (
    <>
      <div className="pageHead">
        <h1>{exam ? "模拟考试" : "课程练习"}</h1>
        <select
          aria-label="选择课程"
          value={c.id}
          onChange={(e) => W(e.target.value)}
        >
          {courses.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </div>
      <SetupBody
        key={c.id + "::" + initialPaper}
        c={c}
        exam={exam}
        initialPaper={initialPaper}
      />
    </>
  );
}
function splitPaper(chapter: string): [string, string] {
  const idx = chapter.indexOf(" / ");
  return idx > 0
    ? [chapter.slice(0, idx), chapter.slice(idx + 3)]
    : ["", chapter];
}
function SetupBody({
  c,
  exam,
  initialPaper = "",
}: {
  c: Course;
  exam: boolean;
  initialPaper?: string;
}) {
  const { state: s } = useHome();
  const papers = coursePapers(c);
  const namedPapers = papers.filter((p) => p !== LOOSE_PAPER);
  const hasLoose = papers.includes(LOOSE_PAPER);
  const looseItems = hasLoose
    ? c.index.filter((q) => !q.chapter.includes(" / "))
    : [];
  const looseChapters = [...new Set(looseItems.map((q) => q.chapter))];
  const [looseChap, LC] = useState("");
  const activeLooseChap = looseChapters.includes(looseChap) ? looseChap : "";
  const looseScoped = activeLooseChap
    ? looseItems.filter((q) => q.chapter === activeLooseChap)
    : looseItems;
  const looseUnseen = looseScoped.filter((q) => !s.marks[q.id]);
  const defaultPaper =
    initialPaper && papers.includes(initialPaper)
      ? initialPaper
      : papers.length > 0
        ? papers.find((p) => {
            const info = paperStat(c, s, p);
            return info.n < info.total;
          }) || papers[0]
        : "";
  const [mode, M] = useState("顺序"),
    [paper, P] = useState(defaultPaper),
    [part, H] = useState(""),
    [type, T] = useState(""),
    [limit, L] = useState(0),
    [mins, V] = useState(45),
    [keepOrder, K] = useState(!!defaultPaper),
    [showCustom, SC] = useState(papers.length === 0),
    [share, S] = useState(false),
    [forking, FK] = useState(false);
  async function forkCourse() {
    if (forking) return;
    FK(true);
    try {
      const newId = await api<string>("course/" + c.id + "/fork", {});
      await refresh();
      notify("已复制到「我的课程」，现在可以自由导入和编辑");
      go("manage/" + newId);
    } catch (e) {
      notify(e);
    } finally {
      FK(false);
    }
  }
  const scoped = paper
    ? c.index.filter((q) => matchPaper(q.chapter, paper))
    : c.index;
  const chapters = [...new Set(scoped.map((q) => q.chapter))],
    types = [...new Set(scoped.map((q) => q.kind))];
  const options = scoped.filter(
    (q) =>
      (!part || q.chapter === part) &&
      (!type || type === q.kind) &&
      (mode !== "未刷" || !s.marks[q.id]) &&
      (mode !== "错题" || s.marks[q.id]?.ok === false) &&
      (mode !== "收藏" || s.favs.includes(q.id)),
  );
  const count = limit > 0 ? Math.min(limit, options.length) : options.length;
  const [weights, A] = useState(
    Object.fromEntries(
      [...new Set(c.index.map((q) => q.kind))].map((t) => [
        t,
        { n: scoped.filter((q) => q.kind === t).length, p: 5 },
      ]),
    ),
  );
  function selectPaper(next: string) {
    P(next);
    H("");
    const list = next
      ? c.index.filter((q) => matchPaper(q.chapter, next))
      : c.index;
    const nextTypes = [...new Set(list.map((q) => q.kind))];
    A(
      Object.fromEntries(
        nextTypes.map((t) => [
          t,
          { n: list.filter((q) => q.kind === t).length, p: weights[t]?.p || 5 },
        ]),
      ),
    );
  }
  const total = types.reduce(
    (z, t) => z + (weights[t]?.n || 0) * (weights[t]?.p || 5),
    0,
  );
  return (
    <div className="settingsBlock">
      <div className="listRow">
        <div className="row">
          <Subject id={c.id} />
          <div>
            <strong>{c.name}</strong>
            <small className="block">
              {c.count} 题 · {c.description || "个人题库"}
            </small>
          </div>
        </div>
        <div className="row wrap">
          <Button
            variant="outline"
            onClick={() => go("read/" + c.id)}
            title="像 PDF / Word 一样上下滑动浏览全部题目"
          >
            <BookOpen />
            通篇浏览
          </Button>
          {c.mine ? (
            <Button variant="outline" onClick={() => go("manage/" + c.id)}>
              <Settings2 />
              管理
            </Button>
          ) : (
            <Button
              variant="outline"
              disabled={forking}
              onClick={() => void forkCourse()}
            >
              <Copy />
              {forking ? "复制中…" : "复制为我的课程"}
            </Button>
          )}
          {c.code && (
            <button className="icon" title="分享" onClick={() => S(true)}>
              <Share2 />
            </button>
          )}
        </div>
      </div>
      {!exam ? (
        <>
          {namedPapers.length > 0 && (
            <section className="paperSection">
              <div className="sectionHead">
                <h2>套卷清单</h2>
                <small>
                  已完成{" "}
                  {
                    namedPapers.filter((p) => {
                      const st = paperStat(c, s, p);
                      return st.total > 0 && st.n === st.total;
                    }).length
                  }{" "}
                  / {namedPapers.length} 套 · 每套独立记录进度
                </small>
              </div>
              <div className="paperList">
                {namedPapers.map((p) => {
                  const st = paperStat(c, s, p);
                  const doneAll = st.total > 0 && st.n === st.total;
                  return (
                    <div key={p} className="paperCard">
                      <div className="min-w-0">
                        <div className="row wrap">
                          <strong className="truncate">{p}</strong>
                          <small>
                            {doneAll
                              ? `已完成 · 掌握 ${pct(st.right, st.n)}`
                              : st.n > 0 || st.activeRun
                                ? `已答 ${st.n} / ${st.total} 题 · 掌握 ${pct(st.right, st.n)}`
                                : `未开始 · ${st.total} 题`}
                            {st.wrong > 0 ? ` · 错 ${st.wrong}` : ""}
                          </small>
                        </div>
                        <Line n={st.n} total={st.total} />
                      </div>
                      <div className="row shrink-0">
                        <Button
                          size="sm"
                          variant={doneAll ? "outline" : "default"}
                          onClick={() => startPaper(c, p, doneAll)}
                        >
                          {doneAll
                            ? "重刷"
                            : st.activeRun || st.n > 0
                              ? "继续"
                              : "开始"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            go("exam/" + c.id + "/" + encodeURIComponent(p))
                          }
                        >
                          模考
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            go("read/" + c.id + "/" + encodeURIComponent(p))
                          }
                        >
                          浏览
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          {hasLoose &&
            (() => {
              const st = paperStat(c, s, LOOSE_PAPER);
              const batch = Math.min(
                20,
                looseUnseen.length || looseScoped.length,
              );
              const pickBatch = () => {
                const pool = looseUnseen.length
                  ? looseUnseen.slice(0, batch)
                  : shuffle(looseScoped).slice(0, batch);
                const label = activeLooseChap
                  ? `${activeLooseChap} · ${looseUnseen.length ? "未刷" : "随机"} ${pool.length} 题`
                  : `补充题库 · ${looseUnseen.length ? "未刷" : "随机"} ${pool.length} 题`;
                start(
                  c,
                  build(
                    c,
                    label,
                    pool.map((q) => q.id),
                  ),
                );
              };
              const pickAll = () => {
                if (!activeLooseChap) {
                  startPaper(c, LOOSE_PAPER, st.total > 0 && st.n === st.total);
                  return;
                }
                const ids = looseScoped.map((q) => q.id);
                const r = build(c, `顺序 · ${activeLooseChap}`, ids);
                r.pos = Math.max(
                  0,
                  ids.findIndex((qid) => !s.marks[qid]),
                );
                start(c, r);
              };
              return (
                <section className="paperSection">
                  <div className="sectionHead">
                    <h2>补充题库</h2>
                    <small>
                      已答 {st.n} / {st.total} 题
                      {st.n > 0 ? ` · 掌握 ${pct(st.right, st.n)}` : ""}
                      {st.wrong > 0 ? ` · 错 ${st.wrong}` : ""}
                    </small>
                  </div>
                  <div className="paperCard stack">
                    <Line n={st.n} total={st.total} />
                    {looseChapters.length > 1 && (
                      <div className="sheetFilters">
                        <button
                          type="button"
                          className={!activeLooseChap ? "active" : ""}
                          onClick={() => LC("")}
                        >
                          全部 <small>{looseItems.length}</small>
                        </button>
                        {looseChapters.map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            className={activeLooseChap === ch ? "active" : ""}
                            onClick={() => LC(ch)}
                          >
                            {ch}{" "}
                            <small>
                              {
                                looseItems.filter((q) => q.chapter === ch)
                                  .length
                              }
                            </small>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="row wrap">
                      <Button size="sm" onClick={pickBatch}>
                        {looseUnseen.length
                          ? `刷 ${batch} 道未刷题`
                          : `随机重刷 ${batch} 题`}
                      </Button>
                      <Button size="sm" variant="outline" onClick={pickAll}>
                        {!activeLooseChap && (st.activeRun || st.n > 0)
                          ? st.n === st.total
                            ? "从头重刷"
                            : "顺序继续"
                          : `顺序全刷（${looseScoped.length} 题）`}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          go(
                            "read/" +
                              c.id +
                              "/" +
                              encodeURIComponent(LOOSE_PAPER),
                          )
                        }
                      >
                        通篇浏览
                      </Button>
                    </div>
                  </div>
                </section>
              );
            })()}
          {papers.length > 0 && (
            <div className="row wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const n = Math.min(20, c.index.length);
                  start(
                    c,
                    build(
                      c,
                      `全课随机 ${n} 题`,
                      shuffle(c.index)
                        .slice(0, n)
                        .map((q) => q.id),
                    ),
                  );
                }}
              >
                全课随机刷 {Math.min(20, c.index.length)} 题
              </Button>
              {stat(c, s).wrong > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    start(
                      c,
                      build(
                        c,
                        "错题",
                        c.index
                          .filter((q) => s.marks[q.id]?.ok === false)
                          .map((q) => q.id),
                      ),
                    )
                  }
                >
                  本课错题专练（{stat(c, s).wrong} 题）
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => SC(!showCustom)}>
                {showCustom ? "收起自定义筛选" : "自定义筛选 / 跨卷混刷"}
                {showCustom ? (
                  <ChevronDown size={15} />
                ) : (
                  <ChevronRight size={15} />
                )}
              </Button>
            </div>
          )}
          {showCustom && (
            <>
              <Tabs
                items={["顺序", "未刷", "随机", "背题", "错题", "收藏"]}
                value={mode}
                onChange={M}
              />
              {papers.length > 0 && (
                <label>
                  试卷 / 分组
                  <select
                    value={paper}
                    onChange={(e) => selectPaper(e.target.value)}
                  >
                    <option value="">全部试卷（{c.count} 题）</option>
                    {papers.map((x) => {
                      const n = c.index.filter((q) =>
                        matchPaper(q.chapter, x),
                      ).length;
                      return (
                        <option key={x} value={x}>
                          {x}（{n} 题）
                        </option>
                      );
                    })}
                  </select>
                </label>
              )}
              <div className="cols">
                <label>
                  章节
                  <select value={part} onChange={(e) => H(e.target.value)}>
                    <option value="">全部章节</option>
                    {chapters.map((x) => (
                      <option key={x} value={x}>
                        {paper ? splitPaper(x)[1] : x}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  题型
                  <select value={type} onChange={(e) => T(e.target.value)}>
                    <option value="">全部题型</option>
                    {types.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="cols">
                <label>
                  本轮题数
                  <select
                    value={limit}
                    onChange={(e) => L(Number(e.target.value))}
                  >
                    <option value={0}>全部（{options.length} 题）</option>
                    {[10, 20, 30, 50].map((n) => (
                      <option key={n} value={n}>
                        最多 {n} 题
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  考试日期
                  <input
                    type="date"
                    value={s.dates[c.id] || ""}
                    onChange={(e) =>
                      change({ dates: { ...s.dates, [c.id]: e.target.value } })
                    }
                  />
                </label>
              </div>
              <div className="row wrap">
                <Button
                  onClick={() => {
                    const ordered =
                      mode === "随机" ? shuffle(options) : options;
                    const picked =
                      limit > 0 ? ordered.slice(0, limit) : ordered;
                    start(
                      c,
                      build(
                        c,
                        paper ? `${mode} · ${paper}` : mode,
                        picked.map((q) => q.id),
                        0,
                        undefined,
                        paper && mode === "顺序" && !part && !type && !limit
                          ? paper
                          : undefined,
                      ),
                    );
                  }}
                >
                  开始{mode === "背题" ? "背题" : "练习"} · {count} 题
                  <ArrowRight />
                </Button>
                <Button variant="outline" onClick={() => go("exam/" + c.id)}>
                  模拟考试
                </Button>
              </div>
            </>
          )}
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const ids = types.flatMap((t) => {
              const pool = scoped.filter((q) => q.kind === t);
              const picked = keepOrder ? pool : shuffle(pool);
              return picked.slice(0, weights[t]?.n || 0).map((q) => q.id);
            });
            start(
              c,
              build(
                c,
                paper ? `模拟考试 · ${paper}` : "模拟考试",
                ids,
                mins,
                Object.fromEntries(types.map((t) => [t, weights[t]?.p || 5])),
              ),
            );
          }}
        >
          <p className="muted">
            {paper
              ? `按「${paper}」组卷，交卷后查看解析。主观题对照答案自评，不自动计分。`
              : "随机组卷，交卷后查看解析。主观题对照答案自评，不自动计分。"}
          </p>
          {papers.length > 0 && (
            <label>
              组卷范围
              <select
                value={paper}
                onChange={(e) => {
                  selectPaper(e.target.value);
                  K(!!e.target.value);
                }}
              >
                <option value="">全部试卷（跨卷随机抽题）</option>
                {papers.map((x) => {
                  const n = c.index.filter((q) =>
                    matchPaper(q.chapter, x),
                  ).length;
                  return (
                    <option key={x} value={x}>
                      {x}（{n} 题）
                    </option>
                  );
                })}
              </select>
            </label>
          )}
          <label className="row">
            <input
              type="checkbox"
              checked={keepOrder}
              onChange={(e) => K(e.target.checked)}
            />
            保持原卷顺序（不随机打乱）
          </label>
          <label>
            时长（分钟）
            <input
              type="number"
              required
              min={1}
              max={240}
              value={mins || ""}
              onChange={(e) => V(+e.target.value)}
            />
          </label>
          <div className="weight">
            <small>题型</small>
            <small>数量</small>
            <small>每题分值</small>
          </div>
          {types.map((t) => (
            <div className="weight" key={t}>
              <b>{t}</b>
              {(["n", "p"] as const).map((k) => (
                <input
                  key={k}
                  aria-label={t + (k === "n" ? "数量" : "分值")}
                  type="number"
                  min={k === "n" ? 0 : 1}
                  required
                  max={
                    k === "n" ? scoped.filter((q) => q.kind === t).length : 100
                  }
                  value={weights[t]?.[k] ?? (k === "n" ? 0 : 5)}
                  onChange={(e) =>
                    A({
                      ...weights,
                      [t]: {
                        n: weights[t]?.n || 0,
                        p: weights[t]?.p || 5,
                        [k]: +e.target.value,
                      },
                    })
                  }
                />
              ))}
            </div>
          ))}
          <Button disabled={!total}>开始考试 · 共 {total} 分</Button>
        </form>
      )}
      {share && <Share c={c} close={() => S(false)} />}
    </div>
  );
}
export function Review({ page }: { page: string }) {
  const { courses, state: s } = useHome(),
    [tab, T] = useState(
      page === "favorites" ? "收藏" : page === "notes" ? "笔记" : "错题本",
    ),
    [query, Q] = useState("");
  const needle = query.trim().toLowerCase();
  const list = courses
    .map((c) => ({
      c,
      ids: c.index
        .filter((q) => {
          const matchTab =
            tab === "收藏"
              ? s.favs.includes(q.id)
              : tab === "笔记"
                ? !!s.notes[q.id]
                : s.marks[q.id]?.ok === false;
          if (!matchTab) return false;
          if (!needle) return true;
          return (
            c.name.toLowerCase().includes(needle) ||
            q.chapter.toLowerCase().includes(needle) ||
            q.kind.toLowerCase().includes(needle) ||
            (s.notes[q.id] || "").toLowerCase().includes(needle)
          );
        })
        .map((q) => q.id),
    }))
    .filter((x) => x.ids.length);
  function removeItem(id: string) {
    if (tab === "收藏") {
      change({ favs: s.favs.filter((k) => k !== id) });
      notify("已取消收藏");
    } else if (tab === "错题本") {
      const m = s.marks[id];
      if (!m) return;
      change({
        marks: { ...s.marks, [id]: { ...m, ok: true, at: Date.now() } },
      });
      notify("已移出错题本");
    }
  }
  return (
    <>
      <h1>我的复习</h1>
      <Tabs items={["错题本", "收藏", "笔记"]} value={tab} onChange={T} />
      <div className="search my-4">
        <Search />
        <input
          placeholder="按课程、章节、题型或笔记筛选"
          value={query}
          onChange={(e) => Q(e.target.value)}
        />
      </div>
      {list.map(({ c, ids }) => (
        <section key={c.id} className="review">
          <div className="listRow">
            <div className="row min-w-0">
              <Subject id={c.id} />
              <b className="truncate">
                {c.name} · {ids.length} 题
              </b>
            </div>
            <Button size="sm" onClick={() => start(c, build(c, tab, ids))}>
              {tab === "错题本" ? "重练" : "练习"}
              <ChevronRight />
            </Button>
          </div>
          {ids.map((id) => {
            const i = c.index.findIndex((q) => q.id === id);
            return (
              <div key={id} className="listRow reviewItem">
                <button
                  className="reviewItemMain"
                  onClick={() => start(c, build(c, tab, [id]))}
                >
                  <div>
                    第 {i + 1} 题 · {c.index[i].chapter}
                    {s.notes[id] && (
                      <small className="block">{s.notes[id]}</small>
                    )}
                  </div>
                  <small className="shrink-0">{c.index[i].kind}</small>
                </button>
                {tab !== "笔记" && (
                  <button
                    className="icon"
                    title={tab === "错题本" ? "移出错题本" : "取消收藏"}
                    aria-label={tab === "错题本" ? "移出错题本" : "取消收藏"}
                    onClick={() => removeItem(id)}
                  >
                    <X />
                  </button>
                )}
              </div>
            );
          })}
        </section>
      ))}
      {!list.length && (
        <Empty>
          {needle
            ? "没有匹配的复习内容。"
            : tab === "错题本"
              ? "没有待复习的错题。答错的题会自动出现在这里。"
              : `还没有${tab}，可以在刷题时添加。`}
          {needle ? (
            <Button variant="outline" onClick={() => Q("")}>
              清除筛选
            </Button>
          ) : (
            <Button onClick={() => go("courses")}>去练习</Button>
          )}
        </Empty>
      )}
    </>
  );
}
export function Stats() {
  const { courses, state: s } = useHome(),
    [open, O] = useState<string>("");
  const all = courses.map((c) => stat(c, s)),
    totalDone = all.reduce((n, x) => n + x.n, 0),
    totalRight = all.reduce((n, x) => n + x.right, 0),
    totalWrong = totalDone - totalRight,
    totalAttempts = Object.values(s.days).reduce((n, d) => n + (d.n || 0), 0),
    daysStreak = streak(s);
  return (
    <>
      <h1>学习统计</h1>
      <div className="statGrid">
        <div className="statCard">
          <small>累计刷题</small>
          <b>{totalAttempts}</b>
        </div>
        <div className="statCard">
          <small>总体掌握率</small>
          <b>{pct(totalRight, totalDone)}</b>
        </div>
        <div className="statCard">
          <small>连续打卡</small>
          <b>{daysStreak} 天</b>
        </div>
        <div className="statCard">
          <small>待清错题</small>
          <b>{totalWrong}</b>
        </div>
      </div>
      <section className="spaced">
        <h2>近 7 天刷题数</h2>
        <TrendBlock />
      </section>
      <h2>课程与章节掌握情况</h2>
      <p className="muted my-3">
        点击课程可展开各章节薄弱点；掌握率按已答题目最近一次的结果统计。
      </p>
      {courses.map((c) => {
        const a = stat(c, s),
          expanded = open === c.id,
          chapters = expanded ? chapterStats(c, s) : [];
        return (
          <div key={c.id} className="courseStatBlock">
            <button
              className="listRow wrap w-full"
              aria-expanded={expanded}
              onClick={() => O(expanded ? "" : c.id)}
            >
              <span className="row min-w-0">
                {expanded ? (
                  <ChevronDown size={16} />
                ) : (
                  <ChevronRight size={16} />
                )}
                <b className="truncate">{c.name}</b>
              </span>
              <small>
                已答 {a.n} / {c.count}　首次正确率 {pct(a.first, a.n)}　掌握率{" "}
                {pct(a.right, a.n)}
              </small>
            </button>
            {expanded && (
              <div className="chapterList">
                {chapters.map((ch) => {
                  const ids = c.index
                    .filter((q) => q.chapter === ch.chapter)
                    .map((q) => q.id);
                  return (
                    <div key={ch.chapter} className="chapterRow">
                      <div className="min-w-0">
                        <div className="row wrap">
                          <span className="truncate">{ch.chapter}</span>
                          <small>
                            {ch.n}/{ch.total} 题 · 掌握 {pct(ch.right, ch.n)}
                            {ch.wrong > 0 ? ` · 错 ${ch.wrong}` : ""}
                          </small>
                        </div>
                        <Line n={ch.right} total={ch.total} />
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => start(c, build(c, "顺序", ids))}
                      >
                        练本章
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      <section className="spaced">
        <h2>考试记录</h2>
        {s.history.length ? (
          s.history.map((x) => (
            <div className="listRow" key={x.at}>
              <b>{x.name}</b>
              <small>{new Date(x.at).toLocaleDateString()}</small>
              {x.score} / {x.total} 分
            </div>
          ))
        ) : (
          <p className="muted mt-3">还没有交卷记录。</p>
        )}
      </section>
    </>
  );
}
export function Settings({
  dark,
  toggle,
}: {
  dark: boolean;
  toggle: () => void;
}) {
  const { guest, name, ai, admin, state: s } = useHome(),
    [key, K] = useState(""),
    [model, M] = useState(ai.model),
    [base, B] = useState(ai.base || "https://api.openai.com/v1"),
    [busy, L] = useState(false);
  async function config(action: string) {
    L(true);
    try {
      if (action === "test") {
        const answer = await stream("test", {});
        notify(answer.slice(0, 50));
      } else {
        await api("config", { base, model, key, clear: action === "clear" });
        K("");
        notify("配置已更新");
      }
      await refresh();
    } catch (e) {
      notify(e);
    } finally {
      L(false);
    }
  }
  return (
    <>
      <h1>设置</h1>
      <div className="settingsBlock">
        <div className="listRow wrap">
          <strong>
            {name} {guest ? "· 体验账号" : ""}
          </strong>
          <Button
            variant="outline"
            onClick={async () => {
              if (guest) go("login");
              else {
                await flush();
                await api("auth/logout", {});
                history.replaceState(null, "", "/");
                location.reload();
              }
            }}
          >
            {guest ? "登录 / 注册" : "退出登录"}
          </Button>
        </div>
        <div className="listRow">
          深色模式
          <Button variant="outline" onClick={toggle}>
            {dark ? <Moon /> : <Sun />}
            {dark ? "已开启" : "已关闭"}
          </Button>
        </div>
        <label className="row">
          <input
            type="checkbox"
            checked={!!s.autoNext}
            onChange={(e) => change({ autoNext: e.target.checked })}
          />
          单选、判断答对后自动进入下一题
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={!!s.autoFill}
            onChange={(e) => change({ autoFill: e.target.checked })}
          />
          练习时遇到无答案题，自动请求 AI 补全
        </label>
        <label>
          每日刷题目标
          <input
            type="number"
            min="1"
            max="999"
            defaultValue={s.goal}
            onBlur={(e) => {
              if (+e.target.value > 0 && e.target.validity.valid)
                change({ goal: +e.target.value });
              else e.target.value = String(s.goal);
            }}
          />
        </label>
        <div className="mobileOnly flex-col items-start gap-2">
          {admin && <RouteButton path="admin">管理后台</RouteButton>}
          <RouteButton path="stats">学习统计</RouteButton>
          <RouteButton path="tutor">问 AI</RouteButton>
          <RouteButton path="square">题库广场</RouteButton>
        </div>
        {!guest && <PasswordChange />}
        {admin && (
          <section className="spaced">
            <h2>AI 接口</h2>
            <p className="muted my-3">
              {ai.ready
                ? ai.shared
                  ? "使用站点配置"
                  : "已配置个人接口"
                : "未连接"}{" "}
              · 今日已调用 {ai.used} / {ai.limit} 次
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void config("save");
              }}
            >
              <label>
                接口地址
                <input
                  required
                  type="url"
                  value={base}
                  onChange={(e) => B(e.target.value)}
                />
                <small>
                  兼容 Chat Completions，可填写任意接口地址，例如
                  https://api.openai.com/v1
                </small>
              </label>
              <label>
                模型名称
                <input
                  required
                  placeholder="填写服务商提供的模型 ID"
                  value={model}
                  onChange={(e) => M(e.target.value)}
                />
              </label>
              <label>
                API Key
                <input
                  type="password"
                  autoComplete="off"
                  placeholder={
                    ai.ready ? "已保存，修改时请重新填写" : "仅保存在服务端"
                  }
                  required
                  value={key}
                  onChange={(e) => K(e.target.value)}
                />
              </label>
              <small>
                使用 AI
                时会将相关题目、作答或选定的导入内容发送给该服务，可能产生费用。
              </small>
              <div className="row wrap">
                <Button disabled={busy}>保存配置</Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!ai.ready || busy}
                  onClick={() => config("test")}
                >
                  测试已存连接
                </Button>
                {ai.ready && !ai.shared && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => confirm("移除个人密钥？") && config("clear")}
                  >
                    移除
                  </Button>
                )}
              </div>
            </form>
          </section>
        )}
        <small className="muted">当前版本：{APP_VERSION}</small>
      </div>
    </>
  );
}
export function ResetPassword() {
  const { name } = useHome();
  return (
    <div className="login">
      <h1>设置新密码</h1>
      <p>
        {name}，你正在使用管理员提供的临时密码。先设置自己的密码，再重新登录。
      </p>
      <PasswordChange />
      <button
        className="textlink"
        onClick={async () => {
          await api("auth/logout", {});
          history.replaceState(null, "", "/#/login");
          location.reload();
        }}
      >
        退出登录
      </button>
    </div>
  );
}
export function Login({
  closed,
  invite,
  guest,
}: {
  closed?: boolean;
  invite?: boolean;
  guest?: boolean;
}) {
  const { site } = useHome();
  const [reg, R] = useState(false),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const form = useForm({
    defaultValues: { name: "", password: "", invite: "" },
  });
  return (
    <div className="login">
      <div className="brand">
        <img
          className={site.logo ? "customLogo" : ""}
          src={site.logo || "/icon.svg"}
          alt=""
        />
        <span className="truncate">{site.name}</span>
      </div>
      {site.description && <p className="muted">{site.description}</p>}
      <h1>{reg ? "创建账号" : "登录"}</h1>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(async (data) => {
            B(true);
            try {
              await flush();
              await api("auth/" + (reg ? "register" : "login"), data);
              history.replaceState(
                null,
                "",
                !reg && location.hash.startsWith("#/admin") ? "/#/admin" : "/",
              );
              location.reload();
            } catch (e) {
              E((e as Error).message);
            } finally {
              B(false);
            }
          })}
        >
          {(["name", "password", "invite"] as const)
            .filter((n) => n !== "invite" || (reg && invite))
            .map((n) => (
              <FormField
                key={n}
                control={form.control}
                name={n}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {
                        {
                          name: "用户名",
                          password: "密码（至少 8 位）",
                          invite: "邀请码",
                        }[n]
                      }
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        required
                        type={n === "password" ? "password" : "text"}
                        autoComplete={
                          n === "password"
                            ? reg
                              ? "new-password"
                              : "current-password"
                            : n === "name"
                              ? "username"
                              : "off"
                        }
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            ))}
          {error && <p className="no">{error}</p>}
          {guest && reg && (
            <small>注册后保留自建课程，清空体验数据和练习记录。</small>
          )}
          <Button disabled={busy}>
            {reg ? "注册并开始" : "登录"}
            <ArrowRight />
          </Button>
        </form>
      </Form>
      {closed ? (
        <small>注册已关闭，请联系管理员。</small>
      ) : (
        <button
          className="textlink"
          onClick={() => {
            R(!reg);
            E("");
          }}
        >
          {reg ? "已有账号，登录" : "注册新账号"}
        </button>
      )}
      {guest && (
        <button className="textlink" onClick={() => go("home")}>
          返回体验
        </button>
      )}
    </div>
  );
}
