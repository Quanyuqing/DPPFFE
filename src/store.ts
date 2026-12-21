import { useSyncExternalStore } from "react";
import { choiceAnswer, judgeAnswer } from "./aiImport";
export const APP_VERSION = "v1.2.0";
export const kinds = [
  "单选题",
  "多选题",
  "判断题",
  "填空题",
  "简答题",
  "计算题",
  "论述题",
  "编程题",
  "应用题",
];
export interface Item {
  id: string;
  chapter: string;
  kind: string;
}
export interface Q extends Item {
  stem: string;
  level: string;
  options: string[];
  answer: string;
  explanation: string;
  pitfall: string;
  source: string;
}
export interface Course {
  id: string;
  name: string;
  description: string;
  count: number;
  index: Item[];
  code: string;
  mine: boolean;
  public: boolean;
  builtIn: boolean;
  rev: number;
}
export interface Full extends Course {
  questions: Q[];
}
export interface Result {
  draft: string;
  done?: boolean;
  ok?: boolean;
  flag?: boolean;
  shown?: boolean;
}
export interface Run {
  cid: string;
  rev: number;
  mode: string;
  paper?: string;
  ids: string[];
  pos: number;
  res: Record<string, Result>;
  end?: number;
  finished?: boolean;
  points?: Record<string, number>;
  time: number;
}
export type Msg = { role: "user" | "assistant"; content: string };
interface Mark {
  first: boolean;
  ok: boolean;
  tries: number;
  at: number;
}
interface State {
  autoFill?: boolean;
  autoNext?: boolean;
  last?: string;
  goal: number;
  marks: Record<string, Mark>;
  dates: Record<string, string>;
  favs: string[];
  notes: Record<string, string>;
  runs: Record<string, Run>;
  paperRuns?: Record<string, Run>;
  days: Record<string, { n: number; right: number }>;
  tasks: Record<string, string[]>;
  chats: Record<string, Msg[]>;
  history: { at: number; name: string; score: number; total: number }[];
  extra: Record<string, Partial<Q>>;
}
interface Home {
  reset?: boolean;
  site: {
    name: string;
    description: string;
    announcement: string;
    logo: string;
  };
  admin: boolean;
  closed: boolean;
  user: string;
  name: string;
  guest: boolean;
  invite?: boolean;
  login?: boolean;
  version: number;
  ai: {
    ready: boolean;
    base: string;
    model: string;
    used: number;
    limit: number;
    shared: boolean;
  };
  courses: Course[];
  state: State;
}
export const today = (n = 0) =>
  new Date(Date.now() + 28800000 + n * 86400000).toISOString().slice(0, 10);
export const pct = (n: number, d: number) =>
  d ? Math.round((n / d) * 100) + "%" : "—";
export function ago(at: number) {
  if (!at) return "未练习";
  const d = Date.now() - at;
  return d < 60000
    ? "刚刚"
    : d < 36e5
      ? `${Math.floor(d / 60000)} 分钟前`
      : d < 864e5
        ? `${Math.floor(d / 36e5)} 小时前`
        : new Date(at).toLocaleDateString("zh-CN", {
            month: "short",
            day: "numeric",
          });
}
export function go(path: string) {
  location.hash = "/" + path;
}
export function notify(msg: unknown) {
  window.dispatchEvent(
    new CustomEvent("notice", {
      detail: msg instanceof Error ? msg.message : String(msg),
    }),
  );
}
export async function api<T = unknown>(
  url: string,
  data?: unknown,
  method?: string,
): Promise<T> {
  const form = data instanceof FormData;
  const r = await fetch("/api/" + url, {
    method: method || (data === undefined ? "GET" : "POST"),
    headers: {
      "x-study": "1",
      ...(form ? {} : { "Content-Type": "application/json" }),
    },
    body: form ? data : JSON.stringify(data),
  });
  const o = await r.json().catch(() => null);
  if (!r.ok)
    throw Error(
      typeof o?.detail === "string"
        ? o.detail
        : r.status === 413
          ? "文件太大，请分批导入"
          : r.status === 422
            ? "请核对题干、选项数量和答案格式"
            : "操作未完成，请稍后重试",
    );
  return o;
}
let home: Home,
  chain = Promise.resolve(),
  version = 0,
  dirty = false,
  conflict = false;
const listeners = new Set<() => void>();
function emit() {
  home = { ...home };
  listeners.forEach((l) => l());
}
export function useHome() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => home,
  );
}
export async function refresh() {
  await flush();
  const next = await api<Home>("home");
  version = next.version;
  conflict = false;
  if (!next.login && !next.reset) {
    const local = localStorage.getItem("pending-" + next.user);
    if (local) {
      const p = JSON.parse(local);
      if (p.version === version) {
        next.state = p.state;
        dirty = true;
      } else notify("云端记录已更新，本机未同步记录已保留在浏览器中");
    }
    next.state = {
      ...{
        goal: 30,
        dates: {},
        marks: {},
        runs: {},
        days: {},
        notes: {},
        tasks: {},
        favs: [],
        chats: {},
        history: [],
        extra: {},
      },
      ...next.state,
    };
  }
  home = next;
  emit();
  if (dirty) void flush().catch(notify);
}
export function change(p: Partial<State>) {
  home.state = { ...home.state, ...p };
  dirty = true;
  emit();
  saveLocal();
  clearTimeout(timer);
  timer = window.setTimeout(() => void flush().catch(notify), 230);
}
let timer: number;
function saveLocal() {
  try {
    localStorage.setItem(
      "pending-" + home.user,
      JSON.stringify({ version, state: home.state }),
    );
  } catch {
    notify("浏览器存储不足，请保持联网");
  }
}
export function flush() {
  chain = chain
    .catch(() => {})
    .then(async () => {
      if (!dirty || !home?.user) return;
      if (conflict) throw Error("进度已在别处更新，请刷新页面");
      const state = home.state;
      try {
        version = await api<number>("state", {
          state,
          user: home.user,
          version,
        });
        if (state === home.state) {
          dirty = false;
          localStorage.removeItem("pending-" + home.user);
        } else saveLocal();
      } catch (e) {
        if (String(e).includes("另一台") || String(e).includes("账号已"))
          conflict = true;
        throw e;
      }
    });
  return chain;
}
window.addEventListener("online", () => void flush().catch(notify));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) void flush().catch(notify);
});
export function stat(c: Course, s: State) {
  const list = c.index.map((i) => s.marks[i.id]).filter(Boolean);
  return {
    n: list.length,
    at: Math.max(0, ...list.map((m) => m.at)),
    right: list.filter((m) => m.ok).length,
    wrong: list.filter((m) => !m.ok).length,
    first: list.filter((m) => m.first).length,
  };
}
export function chapterStats(c: Course, s: State) {
  const map = new Map<
    string,
    { chapter: string; total: number; n: number; right: number; wrong: number }
  >();
  for (const item of c.index) {
    let row = map.get(item.chapter);
    if (!row) {
      row = { chapter: item.chapter, total: 0, n: 0, right: 0, wrong: 0 };
      map.set(item.chapter, row);
    }
    row.total++;
    const m = s.marks[item.id];
    if (m) {
      row.n++;
      if (m.ok) row.right++;
      else row.wrong++;
    }
  }
  return [...map.values()];
}
export function streak(s: State) {
  let count = 0;
  let offset = (s.days[today()]?.n || 0) > 0 ? 0 : -1;
  while ((s.days[today(offset)]?.n || 0) > 0) {
    count++;
    offset--;
  }
  return count;
}
export function current(c: Course, s: State) {
  const run = s.runs[c.id];
  return run?.rev === c.rev && !run.finished ? run : undefined;
}
export const LOOSE_PAPER = "零散题库";
export function matchPaper(chapter: string, paper: string) {
  if (!paper) return true;
  if (paper === LOOSE_PAPER) return !chapter.includes(" / ");
  return chapter.startsWith(paper + " / ");
}
export function coursePapers(c: Course) {
  const named = [
    ...new Set(
      c.index
        .map((q) => {
          const idx = q.chapter.indexOf(" / ");
          return idx > 0 ? q.chapter.slice(0, idx) : "";
        })
        .filter(Boolean),
    ),
  ];
  if (named.length && c.index.some((q) => !q.chapter.includes(" / "))) {
    named.push(LOOSE_PAPER);
  }
  return named;
}
export function paperStat(c: Course, s: State, paper: string) {
  const items = c.index.filter((q) => matchPaper(q.chapter, paper));
  const marks = items.map((q) => s.marks[q.id]).filter(Boolean);
  const pr = s.paperRuns?.[`${c.id}::${paper}`];
  const activeRun = pr?.rev === c.rev && !pr.finished ? pr : undefined;
  return {
    total: items.length,
    n: marks.length,
    right: marks.filter((m) => m.ok).length,
    wrong: marks.filter((m) => !m.ok).length,
    activeRun,
    ids: items.map((q) => q.id),
  };
}
export function startPaper(c: Course, paper: string, restart = false) {
  const s = home.state;
  const info = paperStat(c, s, paper);
  if (!info.ids.length) {
    notify("该试卷暂无题目");
    return;
  }
  let r = !restart ? info.activeRun : undefined;
  if (!r) {
    r = build(c, `顺序 · ${paper}`, info.ids);
    r.paper = paper;
    r.pos = restart
      ? 0
      : Math.max(
          0,
          info.ids.findIndex((id) => !s.marks[id]),
        );
  }
  if (
    current(c, s)?.end &&
    !confirm("开始新练习将替换进行中的模拟考试，确定继续？")
  )
    return;
  const paperRuns = { ...(s.paperRuns || {}), [`${c.id}::${paper}`]: r };
  change({ last: c.id, runs: { ...s.runs, [c.id]: r }, paperRuns });
  go("quiz/" + c.id);
}
export function build(
  c: Course,
  mode = "顺序",
  ids = c.index.map((i) => i.id),
  minutes = 0,
  points?: Record<string, number>,
  paper?: string,
): Run {
  return {
    cid: c.id,
    rev: c.rev,
    mode,
    paper,
    ids,
    pos: 0,
    res: {},
    time: Date.now(),
    end: minutes ? Date.now() + minutes * 60000 : undefined,
    points,
  };
}
export function shuffle<T>(xs: T[]) {
  let a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function start(c: Course, run?: Run) {
  const s = home.state;
  let r = run || current(c, s);
  if (!r) {
    const papers = coursePapers(c);
    if (papers.length > 0) {
      const targetPaper =
        papers.find((p) => {
          const st = paperStat(c, s, p);
          return st.n < st.total;
        }) || papers[0];
      startPaper(c, targetPaper);
      return;
    } else {
      r = build(c);
      r.pos = Math.max(
        0,
        c.index.findIndex((q) => !s.marks[q.id]),
      );
    }
  }
  if (!r.ids.length) {
    if (c.mine && !c.count) go("import/" + c.id);
    else notify("当前筛选下没有可练习的题目");
    return;
  }
  if (
    run &&
    current(c, s)?.end &&
    !confirm("开始新练习将替换进行中的模拟考试，确定继续？")
  )
    return;
  change({ last: c.id, runs: { ...s.runs, [c.id]: r } });
  go("quiz/" + c.id);
}
export function record(s: State, entries: [string, boolean][]) {
  const marks = { ...s.marks },
    days = { ...s.days };
  let d = { ...(days[today()] || { n: 0, right: 0 }) };
  for (const [id, ok] of entries) {
    const m = marks[id];
    marks[id] = {
      first: m?.first ?? ok,
      ok,
      tries: (m?.tries || 0) + 1,
      at: Date.now(),
    };
    d.n++;
    if (ok) d.right++;
  }
  days[today()] = d;
  return { marks, days };
}
export function getState() {
  return home.state;
}
export async function stream(
  action: string,
  body: unknown,
  show?: (v: string) => void,
  signal?: AbortSignal,
) {
  const r = await fetch("/api/ai/" + action, {
    method: "POST",
    headers: { "x-study": "1", "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!r.ok) throw Error((await r.json()).detail || "AI 暂不可用");
  const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
  let t = "",
    pending = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    pending += value;
    let lines = pending.split("\n");
    pending = lines.pop()!;
    for (let line of lines) {
      if (!line.startsWith("data: ")) continue;
      let data = line.slice(6).trim();
      if (data === "[DONE]") {
        if (!t) throw Error("模型未返回内容");
        show?.(t);
        return t;
      }
      const v = JSON.parse(data);
      if (v.error) throw Error(v.error);
      t += v.text;
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) show?.(t);
    }
  }
  throw Error("连接已中断，请重新发送");
}
export async function solve(q: Q) {
  const text = await stream("solve", { q });
  const v = JSON.parse(
    text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1),
  );
  const raw = String(v.answer ?? "").trim();
  let answer = q.answer || raw;
  if (!q.answer && q.options.length) {
    answer = q.kind === "判断题" ? judgeAnswer(raw) : choiceAnswer(raw);
  }
  if (
    !answer ||
    (q.options.length &&
      (!/^[A-H]+$/.test(answer) ||
        Array.from(answer as string).some(
          (a) => !q.options[a.charCodeAt(0) - 65],
        ) ||
        (q.kind !== "多选题" && answer.length !== 1)))
  )
    throw Error("无法确定答案，请手动核对");
  return {
    ...q,
    answer: q.options.length
      ? [...new Set(answer)].sort().join("")
      : q.answer || raw,
    source: q.answer ? q.source : "AI 生成",
    explanation: q.explanation || String(v.explanation || ""),
    pitfall: q.pitfall || String(v.pitfall || ""),
  };
}
