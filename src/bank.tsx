import { useMemo, useState, useRef } from "react";
import {
  FileUp,
  Download,
  Plus,
  Trash2,
  Pencil,
  Check,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Dropzone } from "./components/ui/dropzone";
import {
  TableProvider,
  TableBody,
  TableRow,
  TableCell,
  type ColumnDef,
} from "./components/ui/data-table";
import { Button, Popup, Empty, Wait, useFull } from "./common";
import { AI_WORKERS, parseAiArray, splitForAi } from "./aiImport";
import {
  api,
  useHome,
  go,
  notify,
  refresh,
  start,
  stream,
  kinds,
  solve,
  LOOSE_PAPER,
  matchPaper,
  type Q,
  type Full,
} from "./store";
function normStemKey(q: Q) {
  const s = q.stem
    .normalize("NFKC")
    .toLowerCase()
    .replace(
      /[`*_~>\s\u3000，。、；：？！,.!?;:（）()【】[\]“”"'‘’\-—_]+/g,
      "",
    );
  return s;
}
function mergeDuplicate(prev: Q, next: Q): Q {
  return {
    ...prev,
    options:
      prev.options.length >= next.options.length ? prev.options : next.options,
    answer: prev.answer || next.answer,
    explanation:
      prev.explanation.length >= next.explanation.length
        ? prev.explanation
        : next.explanation,
    pitfall: prev.pitfall || next.pitfall,
    source: prev.answer ? prev.source : next.answer ? next.source : prev.source,
  };
}
function dedupeAppend(existing: Q[], incoming: Q[]) {
  const out = existing.slice();
  const byKey = new Map<string, number>();
  out.forEach((q, idx) => {
    const k = normStemKey(q);
    if (k.length >= 6 && !byKey.has(k)) byKey.set(k, idx);
  });
  let added = 0;
  let dupes = 0;
  for (const q of incoming) {
    const k = normStemKey(q);
    if (k.length >= 6 && byKey.has(k)) {
      const idx = byKey.get(k)!;
      out[idx] = mergeDuplicate(out[idx], q);
      dupes++;
    } else {
      if (k.length >= 6) byKey.set(k, out.length);
      out.push(q);
      added++;
    }
  }
  return { merged: out, added, dupes };
}
async function compressImageIfNeeded(file: File): Promise<File> {
  const isImg =
    file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name);
  if (!isImg || file.size <= 2_500_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const maxSide = 2200;
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bmp.close();
      return file;
    }
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    if (!blob || blob.size >= file.size) return file;
    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], baseName + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}
const blank = (): Q => ({
  id: "tmp" + Math.random().toString(36).slice(2),
  stem: "",
  chapter: "综合练习",
  level: "基础",
  kind: kinds[0],
  options: ["", ""],
  answer: "",
  source: "手动确认",
  explanation: "",
  pitfall: "",
});
function Editor({
  item,
  apply,
  close,
}: {
  item: Q;
  apply: (q: Q) => void;
  close: () => void;
}) {
  const [q, Qset] = useState(item);
  function update(p: Partial<Q>) {
    Qset({ ...q, ...p });
  }
  return (
    <Popup wide title={item.stem ? "校对题目" : "添加题目"} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          let answer = q.answer.trim();
          let options =
            q.kind === "判断题"
              ? ["正确", "错误"]
              : kinds.slice(0, 2).includes(q.kind)
                ? q.options.map((x) => x.trim()).filter(Boolean)
                : [];
          if (kinds.slice(0, 2).includes(q.kind) && options.length < 2)
            return notify("至少添加两个选项");
          if (options.length && answer && !/^[a-hA-H]+$/.test(answer))
            return notify("选择题答案请填选项字母，例如 AC");
          apply({
            ...q,
            answer: options.length ? answer.toUpperCase() : answer,
            options,
            source: !answer
              ? "待补充"
              : answer === item.answer
                ? item.source
                : "手动确认",
          });
          close();
        }}
      >
        <div className="cols">
          <label>
            题型
            <select
              value={q.kind}
              onChange={(e) => update({ kind: e.target.value })}
            >
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            章节
            <input
              value={q.chapter}
              onChange={(e) => update({ chapter: e.target.value })}
            />
          </label>
        </div>
        <label>
          题干
          <textarea
            required
            value={q.stem}
            onChange={(e) => update({ stem: e.target.value })}
          />
        </label>
        {kinds.slice(0, 2).includes(q.kind) && (
          <label>
            选项（每行一个，最多 8 个，不用写字母）
            <textarea
              rows={4}
              value={q.options.join("\n")}
              onChange={(e) => update({ options: e.target.value.split("\n") })}
            />
          </label>
        )}
        <label>
          答案
          {q.kind === "判断题"
            ? "（A 正确，B 错误）"
            : kinds.slice(0, 2).includes(q.kind)
              ? "（填选项字母）"
              : ""}
          <textarea
            rows={2}
            value={q.answer}
            onChange={(e) => update({ answer: e.target.value })}
          />
        </label>
        <label>
          解析
          <textarea
            value={q.explanation}
            onChange={(e) => update({ explanation: e.target.value })}
          />
        </label>
        <label>
          易错点
          <input
            value={q.pitfall}
            onChange={(e) => update({ pitfall: e.target.value })}
          />
        </label>
        <Button>确认题目</Button>
      </form>
    </Popup>
  );
}
export default function Bank({
  id,
  manage = false,
  adminMode = false,
}: {
  id?: string;
  manage?: boolean;
  adminMode?: boolean;
}) {
  return id ? (
    <Existing id={id} manage={manage} adminMode={adminMode} />
  ) : (
    <Workspace adminMode={adminMode} />
  );
}
function Existing({
  id,
  manage,
  adminMode,
}: {
  id: string;
  manage: boolean;
  adminMode: boolean;
}) {
  const { course, error } = useFull(id, adminMode);
  return course?.mine ? (
    <Workspace c={course} manage={manage} adminMode={adminMode} />
  ) : (
    <Wait error={course ? "该课程仅创建者可编辑" : error} />
  );
}
function Workspace({
  c,
  manage,
  adminMode,
}: {
  c?: Full;
  manage?: boolean;
  adminMode?: boolean;
}) {
  const prefix = adminMode ? "admin/bank/" : "course/";
  const { ai, guest } = useHome(),
    [name, N] = useState(c?.name || ""),
    [desc, D] = useState(c?.description || ""),
    [pub, Pub] = useState(c?.public ?? !!adminMode),
    [qs, set] = useState<Q[]>(c?.questions || []),
    [text, T] = useState(""),
    [item, I] = useState<Q>(),
    [busy, B] = useState(""),
    [search, S] = useState(""),
    [page, P] = useState(0),
    [upload, U] = useState(!manage),
    [aiRead, A] = useState(false),
    [batchMode, BM] = useState<"pool" | "separate" | "merge">("separate"),
    [paper, Paper] = useState(""),
    [paperFilter, PF] = useState(""),
    [err, E] = useState("");
  const cancel = useRef(false);
  const missing = qs.filter((q) => !q.answer).length;
  function fail(e: unknown) {
    E(e instanceof Error ? e.message : "操作失败，请检查内容");
    notify(e);
  }
  async function importRows(
    arr: unknown[],
    tag = "",
    noPaper = false,
  ): Promise<Q[]> {
    if (!arr.length) return [];
    const form = new FormData();
    form.set("file", new File([JSON.stringify(arr)], "parse.json"));
    const qsParam = noPaper
      ? "?no_paper=true"
      : tag
        ? `?paper=${encodeURIComponent(tag)}`
        : "";
    return api<Q[]>("import" + qsParam, form);
  }
  async function readOne(
    f?: File,
    tag = "",
    fileNote = "",
    noPaper = false,
  ): Promise<{ rows: Q[]; warning: string }> {
    let rows: Q[] = [];
    let warning = "";
    const uploadFile = f ? await compressImageIfNeeded(f) : undefined;
    if (aiRead) {
      let source: { text?: string; image?: string } = { text };
      if (uploadFile) {
        const doc = new FormData();
        doc.set("file", uploadFile);
        source = await api("import?raw_text=true", doc);
      }
      if (source.image) {
        const res = await stream("parse", source);
        rows = await importRows(parseAiArray(res), tag, noPaper);
      } else {
        const chunks = splitForAi(source.text || "");
        if (!chunks.length) throw Error("没有可识别的文字");
        const done: Q[][] = [];
        const failures: string[] = [];
        let next = 0;
        let finished = 0;
        let found = 0;
        const progress = (extra = "") =>
          B(
            `${fileNote}AI 识别中 · 已完成 ${finished}/${chunks.length} 段 · 已识别 ${found} 题${extra}`,
          );
        const worker = async () => {
          while (next < chunks.length) {
            const i = next++;
            progress();
            let last = 0;
            try {
              const res = await stream("parse", { text: chunks[i] }, (v) => {
                if (v.length - last < 80) return;
                last = v.length;
                progress(` · 当前段已生成 ${v.length} 字`);
              });
              const part = await importRows(parseAiArray(res), tag, noPaper);
              done[i] = part;
              found += part.length;
            } catch (e) {
              failures.push(
                `第 ${i + 1} 段：${e instanceof Error ? e.message : e}`,
              );
            } finally {
              finished++;
              if (finished < chunks.length) progress();
            }
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(AI_WORKERS, chunks.length) }, worker),
        );
        rows = done.flat();
        if (!rows.length) throw Error(failures[0] || "AI 没有识别出题目");
        if (failures.length)
          warning = `部分内容未识别成功：${failures.join("；")}。已保留 ${rows.length} 题，可重新导入缺失部分。`;
      }
    } else {
      const form = new FormData();
      form.set("file", uploadFile || new File([text], "paste.txt"));
      const qsParam = noPaper
        ? "?no_paper=true"
        : tag
          ? `?paper=${encodeURIComponent(tag)}`
          : "";
      rows = await api<Q[]>("import" + qsParam, form);
    }
    return { rows, warning };
  }
  async function read(files?: File[]) {
    E("");
    B("识别中…");
    try {
      const list = files && files.length ? files : [undefined];
      const allImages =
        list.length > 1 &&
        list.every(
          (f) =>
            !!f &&
            (f.type.startsWith("image/") ||
              /\.(png|jpe?g|webp)$/i.test(f.name)),
        );
      const effectiveMode =
        batchMode === "separate" && allImages ? "merge" : batchMode;
      const noPaper = effectiveMode === "pool";
      const existingPapers = new Set(
        qs
          .map((q) => {
            const idx = q.chapter.indexOf(" / ");
            return idx > 0 ? q.chapter.slice(0, idx) : "";
          })
          .filter(Boolean),
      );
      const mergeTag =
        effectiveMode === "merge"
          ? paper.trim() || `试卷 ${existingPapers.size + 1}`
          : "";
      const collected: Q[] = [];
      const warnings: string[] = [];
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const fileNote =
          list.length > 1 ? `[${i + 1}/${list.length} ${f?.name || ""}] ` : "";
        B(`${fileNote}识别中…`);
        const tag =
          effectiveMode === "merge"
            ? mergeTag
            : effectiveMode === "separate" && list.length === 1
              ? paper.trim()
              : "";
        try {
          const { rows, warning } = await readOne(f, tag, fileNote, noPaper);
          collected.push(...rows);
          if (warning) warnings.push(`${f?.name || "粘贴内容"}：${warning}`);
        } catch (e) {
          if (list.length === 1) throw e;
          warnings.push(
            `${f?.name || "文件"}：${e instanceof Error ? e.message : e}`,
          );
        }
      }
      if (!collected.length) throw Error(warnings[0] || "未能识别出题目");
      if (!name) {
        N(
          list.length === 1 && list[0]
            ? list[0].name.replace(/\.[^.]+$/, "")
            : "期末复习",
        );
      }
      const { merged, added, dupes } = dedupeAppend(qs, collected);
      set(merged);
      T("");
      Paper("");
      U(false);
      P(Math.floor(qs.length / 20));
      if (warnings.length) E(warnings.join("；"));
      notify(
        `已导入 ${added} 道新题${dupes ? `（自动去重合并 ${dupes} 道重复题）` : ""}${list.length > 1 ? ` · 共 ${list.length} 个文件` : ""}，请核对答案`,
      );
    } catch (e) {
      fail(e);
    } finally {
      B("");
    }
  }
  async function save() {
    E("");
    B("保存中…");
    try {
      const cid = await api<string>(prefix + (c?.id || "new"), {
        name: name.trim(),
        description: desc,
        public: pub,
        rev: c?.rev || 0,
        questions: qs,
      });
      await refresh();
      go(adminMode ? "admin/banks" : "setup/" + cid);
      notify("已保存课程");
    } catch (e) {
      fail(e);
    } finally {
      B("");
    }
  }
  async function remove() {
    if (
      c &&
      confirm(
        adminMode && c.builtIn
          ? "永久删除该内置题库及其中所有题目？删除后不会在重启时恢复。"
          : "删除整门课程和其中的所有题目？其他人也将无法再练习。",
      )
    ) {
      await api(prefix + c.id, undefined, "DELETE");
      await refresh();
      go(adminMode ? "admin/banks" : "courses");
    }
  }
  async function complete() {
    const pending = qs.filter((q) => !q.answer || !q.explanation);
    if (
      !pending.length ||
      !confirm(
        `将向已配置的 AI 发送 ${pending.length} 道缺答案或解析的题目，可能产生费用。继续？`,
      )
    )
      return;
    cancel.current = false;
    E("");
    try {
      for (const [i, q] of pending.entries()) {
        if (cancel.current) break;
        B(`生成中 ${i + 1} / ${pending.length}`);
        const v = await solve(q);
        set((a) => a.map((x) => (x.id === q.id ? v : x)));
      }
    } catch (e) {
      fail(e);
    } finally {
      B("");
    }
  }
  const columns = useMemo<ColumnDef<Q>[]>(
    () => [
      {
        id: "stem",
        cell: ({ row: { original: q } }) => (
          <button className="bankstem" onClick={() => I(q)}>
            <small>
              {q.kind} · {q.chapter} · {q.source}
            </small>
            <b>{q.stem}</b>
            <small>答案：{q.answer || "待补充"}</small>
          </button>
        ),
      },
      {
        id: "edit",
        cell: ({ row: { original: q } }) => (
          <div className="row justify-end">
            <button className="icon" title="编辑" onClick={() => I(q)}>
              <Pencil />
            </button>
            <button
              className="icon"
              title="移除"
              onClick={() => {
                if (confirm("从当前草稿移除此题？"))
                  set((a) => a.filter((x) => x.id !== q.id));
              }}
            >
              <Trash2 />
            </button>
          </div>
        ),
      },
    ],
    [],
  );
  const paperGroups = useMemo(() => {
    const counts = new Map<string, number>();
    let loose = 0;
    for (const q of qs) {
      const idx = q.chapter.indexOf(" / ");
      if (idx > 0) {
        const g = q.chapter.slice(0, idx);
        counts.set(g, (counts.get(g) || 0) + 1);
      } else {
        loose++;
      }
    }
    if (counts.size > 0 && loose > 0) counts.set(LOOSE_PAPER, loose);
    return [...counts.entries()];
  }, [qs]);
  const activePaper = paperGroups.some(([g]) => g === paperFilter)
    ? paperFilter
    : "";
  const result = qs.filter(
      (q) =>
        (!activePaper || matchPaper(q.chapter, activePaper)) &&
        (q.stem + q.chapter + q.kind)
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    ),
    p = Math.min(page, Math.max(0, Math.ceil(result.length / 20) - 1));
  function renamePaper(oldName: string) {
    const next = prompt(
      oldName === LOOSE_PAPER
        ? `将「${oldName}」归入指定卷名：`
        : `重命名「${oldName}」（填已有卷名可合并）：`,
      oldName === LOOSE_PAPER ? "" : oldName,
    );
    const trimmed = (next || "").trim().slice(0, 24);
    if (!trimmed || trimmed === oldName) return;
    set(
      qs.map((q) => {
        if (oldName === LOOSE_PAPER) {
          return !q.chapter.includes(" / ")
            ? { ...q, chapter: `${trimmed} / ${q.chapter}` }
            : q;
        }
        return q.chapter.startsWith(oldName + " / ")
          ? { ...q, chapter: trimmed + q.chapter.slice(oldName.length) }
          : q;
      }),
    );
    PF(trimmed);
    notify(`已更新为「${trimmed}」`);
  }
  function removePaper(target: string) {
    if (!confirm(`从当前草稿移除「${target}」的全部题目？`)) return;
    set(qs.filter((q) => !matchPaper(q.chapter, target)));
    PF("");
    notify(`已移除「${target}」，记得点底部「保存」生效`);
  }
  function reimportPaper(target: string) {
    if (
      !confirm(
        `清空「${target}」的全部旧题并重新导入？（导入完成并点「保存」后才会正式生效）`,
      )
    )
      return;
    set(qs.filter((q) => !matchPaper(q.chapter, target)));
    PF("");
    if (target === LOOSE_PAPER) {
      BM("pool");
      Paper("");
    } else {
      BM("merge");
      Paper(target);
    }
    U(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
    notify(`已清空「${target}」，请上传新文件`);
  }
  function clearAndReimport() {
    if (
      !confirm(
        `清空当前全部 ${qs.length} 道题并重新导入？（点底部「保存」前不会覆盖服务器上的原题库）`,
      )
    )
      return;
    set([]);
    PF("");
    P(0);
    U(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
    notify("已清空草稿，请重新上传或粘贴题目");
  }
  return (
    <>
      <div className="pageHead">
        <h1>{manage ? "管理题库" : "导入题库"}</h1>
        {adminMode ? (
          <Button variant="outline" onClick={() => go("admin/banks")}>
            返回后台
          </Button>
        ) : (
          c && (
            <Button variant="outline" onClick={() => go("setup/" + c.id)}>
              返回课程
            </Button>
          )
        )}
      </div>
      <div className="settingsBlock">
        <label>
          课程名称
          <input
            placeholder="例如：线性代数"
            maxLength={64}
            value={name}
            onChange={(e) => N(e.target.value)}
          />
        </label>
        {upload && (
          <>
            <div>
              <small className="block mb-2">导入归类方式</small>
              <div
                className="sheetFilters"
                role="radiogroup"
                aria-label="导入归类方式"
              >
                <button
                  type="button"
                  className={batchMode === "pool" ? "active" : ""}
                  onClick={() => BM("pool")}
                >
                  直接汇入总题库（不分卷）
                </button>
                <button
                  type="button"
                  className={batchMode === "separate" ? "active" : ""}
                  onClick={() => BM("separate")}
                >
                  每个文件单独成卷
                </button>
                <button
                  type="button"
                  className={batchMode === "merge" ? "active" : ""}
                  onClick={() => BM("merge")}
                >
                  合并为同一套试卷
                </button>
              </div>
              <small className="block mt-2">
                {batchMode === "pool"
                  ? "适合零散题目、平时作业或分批补充的资料，不加试卷前缀，直接按原章节汇入课程总题库并自动去重。"
                  : batchMode === "separate"
                    ? "适合一次选多套完整试卷（如试卷一、二、三），系统按各自标题或文件名自动分卷；全选拍照图会自动合并为同一套卷。"
                    : "适合同一套卷的多张拍照图或拆成上下两半的文档，选中的文件将统一归入下方卷名。"}
              </small>
            </div>
            {batchMode === "merge" && (
              <label>
                合并后的试卷名称
                <input
                  placeholder="例如：2025期末卷（留空自动编号为 试卷 1）"
                  maxLength={24}
                  value={paper}
                  onChange={(e) => Paper(e.target.value)}
                />
              </label>
            )}
            <Dropzone
              className="drop"
              maxFiles={10}
              maxSize={104857600}
              disabled={!!busy}
              onDrop={(files) => void read(files)}
              onError={() => E("单次最多 10 个文件，每个文件不超过 100 MB")}
            >
              <FileUp />
              <b>点按选择文件（支持多选），或拖到这里</b>
              <small>
                文字 PDF、DOCX、XLSX、TXT、MD、JSON、拍照图片 · 单文件最大 100
                MB（仅提取纯文本入库）
              </small>
            </Dropzone>
            <label>
              或粘贴题目
              <textarea
                rows={6}
                value={text}
                onChange={(e) => T(e.target.value)}
                placeholder={
                  "1. 栈的出入原则是什么？\nA. 先进先出\nB. 后进先出\n答案：B\n解析：最后入栈的元素最先出栈。"
                }
              />
            </label>
            <div className="row wrap">
              <Button disabled={!text.trim() || !!busy} onClick={() => read()}>
                识别题目
              </Button>
              <label className="row">
                <input
                  type="checkbox"
                  checked={aiRead}
                  disabled={!ai.ready}
                  onChange={(e) => A(e.target.checked)}
                />{" "}
                AI 识别{!ai.ready ? "（需配置）" : ""}
              </label>
            </div>
            <small>
              每次最多 500 题，单文件最大 100
              MB（原始文件不落盘，仅提取纯文本题目入库）。勾选「AI
              识别」后长文档会自动分段处理并显示进度，材料未印出选项的选择题会按解析补全（标记为
              AI 生成）。表格首行用「题目、A、B、答案、解析、章节」。AI
              识别会发送文档文字或图片；手机高清大图上传前会自动在浏览器端无损缩放压缩，不打回原图。
            </small>
          </>
        )}
        {busy && (
          <div className="row" role="status">
            {busy}
            {busy.startsWith("生成") && (
              <Button
                variant="outline"
                onClick={() => {
                  cancel.current = true;
                }}
              >
                停止
              </Button>
            )}
          </div>
        )}
        {err && (
          <p role="alert" className="no">
            {err}
          </p>
        )}
        <fieldset disabled={!!busy} className="settingsBlock">
          <div className="row wrap">
            <Button variant="outline" onClick={() => I(blank())}>
              <Plus />
              手动添加
            </Button>
            {!upload && (
              <Button variant="outline" onClick={() => U(true)}>
                <FileUp />
                追加导入
              </Button>
            )}
            {!!qs.length && (
              <Button
                variant="outline"
                className="no"
                onClick={clearAndReimport}
              >
                <Trash2 />
                清空并重新导入
              </Button>
            )}
            {!!qs.length && (
              <Button
                variant="outline"
                onClick={() => {
                  const blob = new Blob(
                    [
                      JSON.stringify(
                        {
                          name: name.trim() || "未命名题库",
                          description: desc.trim(),
                          questions: qs,
                        },
                        null,
                        2,
                      ),
                    ],
                    { type: "application/json;charset=utf-8" },
                  );
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = (name.trim() || "bank") + ".json";
                  a.click();
                  URL.revokeObjectURL(url);
                  notify("已导出 JSON 题库");
                }}
              >
                <Download />
                导出 JSON
              </Button>
            )}
            {!!qs.length &&
              qs.some((q) => !q.answer || !q.explanation) &&
              ai.ready && (
                <Button variant="outline" onClick={complete}>
                  AI 补充缺项
                </Button>
              )}
          </div>
          {!!qs.length && (
            <>
              <h2>预览 · {qs.length} 题</h2>
              <small>
                {qs.length - missing} 题有答案，{missing}{" "}
                题待补充。点击题目校对，保存后生效。
              </small>
              {paperGroups.length > 0 && (
                <div className="row wrap">
                  <div className="sheetFilters">
                    <button
                      type="button"
                      className={!activePaper ? "active" : ""}
                      onClick={() => {
                        PF("");
                        P(0);
                      }}
                    >
                      全部<small>{qs.length}</small>
                    </button>
                    {paperGroups.map(([g, n]) => (
                      <button
                        key={g}
                        type="button"
                        className={activePaper === g ? "active" : ""}
                        onClick={() => {
                          PF(g);
                          P(0);
                        }}
                      >
                        {g}
                        <small>{n}</small>
                      </button>
                    ))}
                  </div>
                  {activePaper && (
                    <div className="row wrap">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => reimportPaper(activePaper)}
                      >
                        <FileUp />
                        重导「{activePaper}」
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => renamePaper(activePaper)}
                      >
                        {activePaper === LOOSE_PAPER
                          ? "归入指定卷"
                          : "重命名本卷"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="no"
                        onClick={() => removePaper(activePaper)}
                      >
                        <Trash2 />
                        删除「{activePaper}」
                      </Button>
                    </div>
                  )}
                </div>
              )}
              <input
                placeholder="按题干、题型、章节搜索"
                value={search}
                onChange={(e) => {
                  S(e.target.value);
                  P(0);
                }}
              />
              <TableProvider
                data={result.slice(p * 20, p * 20 + 20)}
                columns={columns}
                className="bankTable"
              >
                <TableBody>
                  {({ row }) => (
                    <TableRow key={row.id} row={row}>
                      {({ cell }) => <TableCell key={cell.id} cell={cell} />}
                    </TableRow>
                  )}
                </TableBody>
              </TableProvider>
              {result.length > 20 && (
                <div className="row">
                  <Button
                    variant="outline"
                    onClick={() => P(p - 1)}
                    disabled={p === 0}
                  >
                    <ChevronLeft />
                  </Button>
                  {p + 1} / {Math.ceil(result.length / 20)}
                  <Button
                    variant="outline"
                    onClick={() => P(p + 1)}
                    disabled={(p + 1) * 20 >= result.length}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              )}
            </>
          )}
          <label>
            课程简介
            <input
              value={desc}
              maxLength={240}
              onChange={(e) => D(e.target.value)}
              placeholder="选填"
            />
          </label>
          {!guest && (adminMode || !c?.builtIn) && (
            <label className="row">
              <input
                type="checkbox"
                checked={pub}
                onChange={(e) => Pub(e.target.checked)}
              />
              发布到站内题库广场
            </label>
          )}
          <div className="row wrap">
            <Button
              disabled={!name.trim() || (!c && !qs.length)}
              onClick={save}
            >
              <Check />
              保存题库
            </Button>
            {c && (adminMode || !c.builtIn) && (
              <Button
                variant="ghost"
                className="no"
                onClick={() => remove().catch(fail)}
              >
                删除课程
              </Button>
            )}
          </div>
        </fieldset>
      </div>
      {item && (
        <Editor
          item={item}
          close={() => I(undefined)}
          apply={(q) =>
            set(
              qs.includes(item)
                ? qs.map((x) => (x === item ? q : x))
                : [...qs, q],
            )
          }
        />
      )}
    </>
  );
}
