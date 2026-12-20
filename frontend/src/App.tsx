import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Boxes,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Info,
  Package,
  Plus,
  QrCode,
  Search,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";

import { API, request } from "./api";
import { Finance, money, type Expense } from "./Finance";
import { Wallet, Printer } from "lucide-react";
import { Brand } from "./Brand";
type Stage = "before" | "moving_day" | "after";
type Tab = "finance" | "tasks" | "things" | "checklist" | "guides";
type Task = {
  id: string;
  title: string;
  deadline: string;
  stage: Stage;
  done: boolean;
};
type BoxData = {
  number: number;
  id: string;
  name: string;
  room: string;
  status: string;
  qr_token: string;
};
type Item = {
  id: string;
  name: string;
  box_id: string;
  room: string;
  fragile: boolean;
  essential: boolean;
  owner: string;
  packed: boolean;
  status: string;
};
type Note = { id: string; title: string; content: string; color: string };
type Guide = { id: string; title: string; content: string };
type ChecklistEntry = {
  id: string;
  name: string;
  room: string;
  packed: boolean;
  item_id: string | null;
};
type SetInfo = { id: string; name: string };

const stages: { id: Stage; title: string }[] = [
  { id: "before", title: "Заранее" },
  { id: "moving_day", title: "День переезда" },
  { id: "after", title: "После" },
];
const rooms = [
  "Кухня",
  "Спальня",
  "Гостиная",
  "Ванная",
  "Прихожая",
  "Без комнаты",
];
const sendStatuses = [
  "Заполнена",
  "Ждет отправки",
  "В пути",
  "Доставлено",
  "Разобрано",
] as const;

function App({ login }: { login: string }) {
  const [day, setDay] = useState("");
  const [budget, setBudget] = useState(0);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loaded, ready] = useState(false);
  const [printAll, labels] = useState(false);
  const [editing, edit] = useState("");
  const [saving, savingNow] = useState(false);
  const spending = expenses.reduce((sum, e) => sum + e.amount, 0);
  async function logout() {
    try {
      await request("/logout", { method: "POST" });
      location.replace("/");
    } catch {
      setError("Не удалось выйти. Проверьте соединение");
    }
  }

  const [sets, setSets] = useState<SetInfo[]>([]);
  const setId = new URLSearchParams(location.search).get("move") || "";
  const [setName, setSetName] = useState("");
  const showStart = !setId;
  const [tab, setTab] = useState<Tab>("tasks");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [boxes, setBoxes] = useState<BoxData[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [checklist, setChecklist] = useState<ChecklistEntry[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [qrModal, setQrModal] = useState<BoxData | null>(null);
  const [highlightTaskId, setHighlightTaskId] = useState<string | null>(null);
  const [expandedBoxes, setExpandedBoxes] = useState<Set<string>>(new Set());

  const [taskModal, setTaskModal] = useState(false);
  const [itemModal, setItemModal] = useState(false);
  const [boxModal, setBoxModal] = useState(false);
  const [noteModal, setNoteModal] = useState(false);
  const [guideModal, setGuideModal] = useState(false);
  const [checklistModal, setChecklistModal] = useState(false);

  const [taskTitle, setTaskTitle] = useState("");
  const [taskDeadline, setTaskDeadline] = useState("");
  const [taskStage, setTaskStage] = useState<Stage>("before");
  const [itemName, setItemName] = useState("");
  const [itemRoom, setItemRoom] = useState("Кухня");
  const [customItemRoom, setCustomItemRoom] = useState("");
  const [itemBox, setItemBox] = useState("");
  const [owner, setOwner] = useState("");
  const [fragile, setFragile] = useState(false);
  const [essential, setEssential] = useState(false);
  const [boxName, setBoxName] = useState("");
  const [boxRoom, setBoxRoom] = useState("Кухня");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [guideTitle, setGuideTitle] = useState("");
  const [guideContent, setGuideContent] = useState("");
  const [checklistName, setChecklistName] = useState("");
  const [checklistRoom, setChecklistRoom] = useState("Кухня");

  const loadSets = useCallback(async () => {
    try {
      const result = await request<SetInfo[]>("/sets");
      setSets(Array.isArray(result) ? result : []);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Не удалось загрузить переезды",
      );
    }
  }, [setId]);

  const loadAll = useCallback(async () => {
    if (!setId) return;
    setBusy(true);
    setError("");
    try {
      const data = await request<{
        day: string;
        budget: number;
        expenses: Expense[];
        tasks: Task[];
        boxes: BoxData[];
        items: Item[];
        notes: Note[];
        guides: Guide[];
        checklist: ChecklistEntry[];
      }>("/overview", undefined, setId);
      const b = data.boxes;
      setDay(data.day);
      setBudget(data.budget);
      setExpenses(data.expenses);
      setTasks(data.tasks);
      setBoxes(b);
      setItems(data.items);
      setNotes(data.notes);
      setGuides(data.guides);
      setChecklist(data.checklist);
      ready(true);
      setItemBox((current) =>
        b.some((box) => box.id === current) ? current : b[0]?.id || "",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Не удалось загрузить данные. Проверьте backend.",
      );
    } finally {
      setBusy(false);
    }
  }, [setId]);

  useEffect(() => {
    void loadSets();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (setId && !showStart) void loadAll();
  }, [setId, showStart, loadAll]);

  async function action(fn: () => Promise<unknown>) {
    setError("");
    if (saving) return false;
    savingNow(true);
    try {
      await fn();
      await loadAll();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
      return false;
    } finally {
      savingNow(false);
    }
  }
  function save(path: string, method: string, body?: object) {
    return action(() =>
      request(path, { method, body: JSON.stringify(body) }, setId),
    );
  }
  async function createSet() {
    const name = setName.trim() || "Мой переезд";
    try {
      const created = await request<SetInfo>("/sets", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      location.assign("/?move=" + created.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось создать переезд");
    }
  }

  async function deleteSet(id: string) {
    const found = sets.find((s) => s.id === id);
    if (
      !found ||
      !window.confirm(
        `Удалить переезд «${found.name}»? Все его данные будут удалены.`,
      )
    )
      return;
    try {
      await request<{ ok: boolean; active_set_id: string }>(`/sets/${id}`, {
        method: "DELETE",
      });
      await loadSets();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось удалить набор");
    }
  }

  function toggleBoxExpanded(boxId: string) {
    setExpandedBoxes((current) => {
      const next = new Set(current);
      if (next.has(boxId)) next.delete(boxId);
      else next.add(boxId);
      return next;
    });
  }

  async function addTask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    if (
      !(await action(async () => {
        const created = await request<Task>(
          "/tasks",
          {
            method: "POST",
            body: JSON.stringify({
              title: taskTitle.trim(),
              deadline: taskDeadline,
              stage: taskStage,
            }),
          },
          setId,
        );
        if (created?.id) {
          setHighlightTaskId(created.id);
          setTimeout(() => setHighlightTaskId(null), 2000);
        }
      }))
    )
      return;
    setTaskTitle("");
    setTaskDeadline("");
    setTaskModal(false);
  }
  async function addItem(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!itemName.trim() || !itemBox) {
      setError("Укажите название вещи и коробку");
      return;
    }
    const room =
      itemRoom === "Другая комната" ? customItemRoom.trim() : itemRoom;
    if (!room) {
      setError("Укажите название комнаты");
      return;
    }
    if (
      !(await action(() =>
        request(
          editing ? "/items/" + editing : "/items",
          {
            method: editing ? "PATCH" : "POST",
            body: JSON.stringify({
              name: itemName.trim(),
              box_id: itemBox,
              room,
              owner: owner.trim(),
              fragile,
              essential,
            }),
          },
          setId,
        ),
      ))
    )
      return;
    edit("");
    setItemRoom("Кухня");
    setExpandedBoxes((prev) => new Set([...prev, itemBox]));
    setItemName("");
    setOwner("");
    setFragile(false);
    setEssential(false);
    setCustomItemRoom("");
    setItemModal(false);
  }
  async function addBox(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!boxName.trim()) return;
    if (
      !(await action(() =>
        request(
          "/boxes",
          {
            method: "POST",
            body: JSON.stringify({
              name: boxName.trim(),
              room: boxRoom,
              status: "Упаковывается",
            }),
          },
          setId,
        ),
      ))
    )
      return;
    setBoxName("");
    setBoxModal(false);
  }
  async function addNote(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    if (
      !(await action(() =>
        request(
          "/notes",
          {
            method: "POST",
            body: JSON.stringify({
              title: noteTitle.trim(),
              content: noteContent,
              color: "green",
            }),
          },
          setId,
        ),
      ))
    )
      return;
    setNoteTitle("");
    setNoteContent("");
    setNoteModal(false);
  }
  async function addGuide(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!guideTitle.trim() || !guideContent.trim()) return;
    if (
      !(await action(() =>
        request(
          "/guides",
          {
            method: "POST",
            body: JSON.stringify({
              title: guideTitle.trim(),
              content: guideContent.trim(),
            }),
          },
          setId,
        ),
      ))
    )
      return;
    setGuideTitle("");
    setGuideContent("");
    setGuideModal(false);
  }
  async function addChecklistEntry(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!checklistName.trim()) return;
    if (
      !(await action(() =>
        request(
          "/checklist/items",
          {
            method: "POST",
            body: JSON.stringify({
              name: checklistName.trim(),
              room: checklistRoom,
            }),
          },
          setId,
        ),
      ))
    )
      return;
    setChecklistName("");
    setChecklistModal(false);
  }

  async function toggleTask(task: Task, done: boolean) {
    setError("");
    setTasks((current) =>
      current.map((entry) =>
        entry.id === task.id ? { ...entry, done } : entry,
      ),
    );
    try {
      await request(
        `/tasks/${task.id}`,
        { method: "PATCH", body: JSON.stringify({ done }) },
        setId,
      );
      await loadAll();
    } catch (e) {
      setTasks((current) =>
        current.map((entry) =>
          entry.id === task.id ? { ...entry, done: task.done } : entry,
        ),
      );
      setError(e instanceof Error ? e.message : "Не удалось обновить задачу");
    }
  }

  async function removeTask(task: Task) {
    if (!window.confirm(`Удалить задачу «${task.title}»?`)) return;
    await action(() =>
      request(`/tasks/${task.id}`, { method: "DELETE" }, setId),
    );
  }
  async function removeItem(item: Item) {
    if (!window.confirm(`Удалить вещь «${item.name}»?`)) return;
    await action(() =>
      request(`/items/${item.id}`, { method: "DELETE" }, setId),
    );
  }
  async function removeBox(box: BoxData) {
    if (
      !window.confirm(
        `Удалить коробку «${box.name}» вместе со всеми вещами внутри?`,
      )
    )
      return;
    await action(() =>
      request(`/boxes/${box.id}`, { method: "DELETE" }, setId),
    );
  }
  async function removeNote(note: Note) {
    if (!window.confirm(`Удалить заметку «${note.title}»?`)) return;
    await action(() =>
      request(`/notes/${note.id}`, { method: "DELETE" }, setId),
    );
  }
  async function removeGuide(guide: Guide) {
    if (!window.confirm(`Удалить памятку «${guide.title}»?`)) return;
    await action(() =>
      request(`/guides/${guide.id}`, { method: "DELETE" }, setId),
    );
  }
  async function removeChecklistEntry(entry: ChecklistEntry) {
    if (entry.item_id) return;
    if (!window.confirm(`Удалить пункт «${entry.name}» из чек-листа?`)) return;
    await action(() =>
      request(`/checklist/items/${entry.id}`, { method: "DELETE" }, setId),
    );
  }
  async function toggleChecklist(entry: ChecklistEntry, packed: boolean) {
    setError("");
    setChecklist((current) =>
      current.map((row) => (row.id === entry.id ? { ...row, packed } : row)),
    );
    if (entry.item_id)
      setItems((current) =>
        current.map((item) =>
          item.id === entry.item_id
            ? { ...item, packed, status: packed ? "Упаковано" : "Не упаковано" }
            : item,
        ),
      );
    try {
      await request(
        `/checklist/items/${entry.id}`,
        { method: "PATCH", body: JSON.stringify({ packed }) },
        setId,
      );
      await loadAll();
    } catch (e) {
      setChecklist((current) =>
        current.map((row) =>
          row.id === entry.id ? { ...row, packed: entry.packed } : row,
        ),
      );
      if (entry.item_id)
        setItems((current) =>
          current.map((item) =>
            item.id === entry.item_id
              ? {
                  ...item,
                  packed: entry.packed,
                  status: entry.packed ? "Упаковано" : "Не упаковано",
                }
              : item,
          ),
        );
      setError(e instanceof Error ? e.message : "Не удалось обновить чек-лист");
    }
  }

  const filteredItems = useMemo(
    () =>
      items.filter((item) => {
        const boxName = boxes.find((box) => box.id === item.box_id)?.name || "";
        return `${item.name} ${item.room} ${boxName} ${item.owner}`
          .toLowerCase()
          .includes(query.trim().toLowerCase());
      }),
    [items, boxes, query],
  );
  const completed = tasks.filter((task) => task.done).length;
  const packedCount = items.filter((item) => item.packed).length;
  const statusClass = (status: string) =>
    status === "Заполнена" || status === "Доставлено" || status === "Разобрано"
      ? "green"
      : status === "В пути"
        ? "blue"
        : status === "Ждет отправки"
          ? "yellow"
          : "yellow";

  const checklistItems = checklist.filter((e) => e.item_id);
  const manualChecklist = checklist.filter((e) => !e.item_id);
  const today = new Date().toLocaleDateString("sv-SE");
  const diff = day
    ? Math.round((Date.parse(day) - Date.parse(today)) / 86400000)
    : 0;
  const dateLabel = day
    ? new Date(day + "T00:00:00").toLocaleDateString("ru-RU")
    : "Указать дату";
  const matches = boxes.filter(
    (b) =>
      !query.trim() ||
      [b.room, b.name, "№" + b.number].some((x) =>
        x.toLowerCase().includes(query.trim().toLowerCase()),
      ) ||
      filteredItems.some((i) => i.box_id === b.id),
  );
  const delivered = boxes.filter((b) =>
    ["Доставлено", "Разобрано"].includes(b.status),
  ).length;
  const top = (
    <header className="topbar">
      <Brand />
      <div className="account">
        {!showStart && <a href="/">Мои переезды</a>}
        <span>{login}</span>
        <button className="text-btn" onClick={logout}>
          Выйти
        </button>
      </div>
    </header>
  );
  function itemForm(boxId: string, item?: Item) {
    edit(item?.id || "");
    setItemBox(boxId);
    setItemName(item?.name || "");
    setOwner(item?.owner || "");
    setFragile(!!item?.fragile);
    setEssential(!!item?.essential);
    const room =
      item?.room || boxes.find((b) => b.id === boxId)?.room || "Кухня";
    setItemRoom(rooms.includes(room) ? room : "Другая комната");
    setCustomItemRoom(rooms.includes(room) ? "" : room);
    setItemModal(true);
  }

  if (showStart)
    return (
      <div className="app-shell">
        {top}
        <main>
          <section className="start-hero">
            <div>
              <p className="eyebrow">ЛИЧНЫЙ КАБИНЕТ</p>
              <h1>Мои переезды</h1>
              <p>Создайте план или продолжите упаковку.</p>
            </div>
            <img src="/moving.svg" alt="" />
          </section>
          <section className="section-panel">
            {error && (
              <div className="error-banner">
                <AlertCircle size={18} />
                <span>{error}</span>
                <button onClick={() => setError("")} aria-label="Закрыть">
                  <X size={16} />
                </button>
              </div>
            )}
            <form
              className="new-set-form"
              onSubmit={(e) => {
                e.preventDefault();
                void createSet();
              }}
            >
              <label className="field">
                <span>Название переезда</span>
                <input
                  required
                  maxLength={120}
                  value={setName}
                  onChange={(e) => setSetName(e.target.value)}
                  placeholder="Например, На Петроградскую"
                />
              </label>
              <button className="primary-btn" type="submit">
                <Plus size={16} /> Создать переезд
              </button>
            </form>
            <div className="set-list">
              {sets.map((s) => (
                <article className="content-card set-card" key={s.id}>
                  <div>
                    <h3>{s.name}</h3>
                    <p className="muted">План переезда</p>
                  </div>
                  <div className="inline-actions">
                    <button
                      className="primary-btn"
                      onClick={() => {
                        location.assign("/?move=" + s.id);
                      }}
                    >
                      Открыть
                    </button>
                    <button
                      className="icon-btn"
                      title="Удалить переезд"
                      aria-label={`Удалить ${s.name}`}
                      onClick={() => void deleteSet(s.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </article>
              ))}
              {sets.length === 0 && (
                <p className="empty-small">Здесь появятся ваши переезды.</p>
              )}
            </div>
          </section>
        </main>
        <footer className="footer">
          <span>Переезд без хаоса</span>
          <span>© NESTIMS &amp; Team</span>
        </footer>
      </div>
    );

  return (
    <div className="app-shell">
      {top}
      <main>
        <section className="welcome">
          <div>
            <p className="eyebrow">ПЛАН ПЕРЕЕЗДА</p>
            <h2>{sets.find((s) => s.id === setId)?.name || "Мой переезд"}</h2>
          </div>
          <button className="secondary-btn" onClick={() => setTab("finance")}>
            {dateLabel}
            {day &&
              (diff === 0
                ? " · Сегодня"
                : diff > 0
                  ? " · Осталось дней: " + diff
                  : " · Дата прошла")}
          </button>
        </section>
        <div className="stats">
          {(
            [
              ["tasks", "Задачи выполнены", completed, tasks.length],
              ["things", "Вещи упакованы", packedCount, items.length],
              ["things", "Коробки доставлены", delivered, boxes.length],
              ["finance", "Расходы", spending, budget],
            ] as const
          ).map(([id, title, value, max]) => (
            <button key={title} onClick={() => setTab(id)}>
              <span>{title}</span>
              <b>{id === "finance" ? money(value) : value + " / " + max}</b>
              <div className="progress-track">
                <div
                  className="progress-value"
                  style={{
                    width: (max ? Math.min((value / max) * 100, 100) : 0) + "%",
                  }}
                />
              </div>
            </button>
          ))}
        </div>
        <nav className="tabs">
          {(
            [
              { id: "tasks", label: "Задачи", Icon: ClipboardList },
              { id: "things", label: "Вещи", Icon: Boxes },
              { id: "checklist", label: "Чек-лист", Icon: Check },
              { id: "guides", label: "Памятки", Icon: BookOpen },
              { id: "finance", label: "Бюджет", Icon: Wallet },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              className={`tab ${tab === id ? "active" : ""}`}
              onClick={() => setTab(id)}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}
        </nav>
        {error && (
          <div className="error-banner">
            <AlertCircle size={18} />
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Закрыть">
              <X size={16} />
            </button>
          </div>
        )}
        {!loaded && (
          <div className="loading">
            {busy ? (
              "Загрузка…"
            ) : (
              <button onClick={loadAll}>Повторить загрузку</button>
            )}
          </div>
        )}
        {loaded && (
          <>
            {tab === "finance" && (
              <Finance {...{ day, budget, expenses, save }} />
            )}

            {tab === "tasks" && (
              <section className="section-panel">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">ПЛАН ДЕЙСТВИЙ</p>
                    <h2>Задачи переезда</h2>
                    <p className="muted">
                      Двигайтесь по этапам – по одной задаче за раз.
                    </p>
                  </div>
                  <button
                    className="primary-btn"
                    onClick={() => setTaskModal(true)}
                  >
                    <Plus size={17} /> Добавить задачу
                  </button>
                </div>
                <div className="stage-grid">
                  {stages.map((stage) => {
                    const active = tasks.filter(
                      (t) => t.stage === stage.id && !t.done,
                    );
                    return (
                      <section className="stage-column" key={stage.id}>
                        <div className="stage-title">
                          <h3>{stage.title}</h3>
                          <span>{active.length}</span>
                        </div>
                        <div className="task-list">
                          {active.map((task) => (
                            <article
                              className={`task-card ${highlightTaskId === task.id ? "task-highlight" : ""}`}
                              key={task.id}
                            >
                              <button
                                className="check-circle"
                                aria-label="Отметить выполненной"
                                onClick={() => void toggleTask(task, true)}
                              />
                              <div className="task-copy">
                                <strong>{task.title}</strong>
                                {task.deadline && (
                                  <small>
                                    Дедлайн:{" "}
                                    {new Date(
                                      `${task.deadline}T00:00:00`,
                                    ).toLocaleDateString("ru-RU")}
                                  </small>
                                )}
                              </div>
                              <button
                                className="icon-btn"
                                aria-label="Удалить задачу"
                                title="Удалить задачу"
                                onClick={() => void removeTask(task)}
                              >
                                <Trash2 size={15} />
                              </button>
                            </article>
                          ))}
                          {active.length === 0 && (
                            <div className="empty-small">Пока тут пусто</div>
                          )}
                        </div>
                      </section>
                    );
                  })}
                </div>
                <div className="completed-section">
                  <h3>
                    <Check size={17} /> Выполнено <span>{completed}</span>
                  </h3>
                  <div className="completed-list">
                    {tasks
                      .filter((t) => t.done)
                      .map((task) => (
                        <div className="completed-task" key={task.id}>
                          <button
                            className="check-circle checked"
                            aria-label="Вернуть в задачи"
                            onClick={() => void toggleTask(task, false)}
                          >
                            <Check size={13} />
                          </button>
                          <span>{task.title}</span>
                          <button
                            className="text-btn"
                            onClick={() => void removeTask(task)}
                          >
                            <Trash2 size={14} /> Удалить
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              </section>
            )}

            {tab === "things" && (
              <section className="section-panel">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">ИНВЕНТАРЬ</p>
                    <h2>Ваши вещи и коробки</h2>
                    <p className="muted">
                      Следите за содержимым каждой коробки.
                    </p>
                  </div>
                  <button
                    className="primary-btn"
                    onClick={() => itemForm(boxes[0].id)}
                    disabled={boxes.length === 0}
                  >
                    <Plus size={17} /> Добавить вещь
                  </button>
                </div>
                <div className="searchbar">
                  <Search size={18} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Найти вещь, комнату, владельца или коробку…"
                  />
                  {query && (
                    <button
                      className="icon-btn"
                      onClick={() => setQuery("")}
                      aria-label="Очистить поиск"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
                <div className="tools">
                  <button
                    className="primary-btn"
                    onClick={() => setBoxModal(true)}
                  >
                    + Новая коробка
                  </button>
                  {boxes.length > 0 && (
                    <button
                      className="secondary-btn"
                      onClick={() => labels(true)}
                    >
                      <Printer size={16} />
                      Этикетки ({boxes.length})
                    </button>
                  )}
                </div>
                {!matches.length && (
                  <p className="empty-small">
                    {boxes.length
                      ? "Ничего не найдено. Проверьте запрос."
                      : "Создайте первую коробку, затем добавьте вещи."}
                  </p>
                )}
                <div className="box-grid">
                  {matches.map((box) => {
                    const boxItems = (
                      [box.name, box.room, "№" + box.number].some((x) =>
                        x.toLowerCase().includes(query.trim().toLowerCase()),
                      )
                        ? items
                        : filteredItems
                    ).filter((item) => item.box_id === box.id);
                    const isReady = box.status !== "Упаковывается";
                    const sendStatus = sendStatuses.includes(
                      box.status as (typeof sendStatuses)[number],
                    )
                      ? box.status
                      : "Ждет отправки";
                    const isExpanded =
                      !!query.trim() || expandedBoxes.has(box.id);
                    return (
                      <article
                        className={`box-card ${isExpanded ? "box-card-expanded" : ""}`}
                        key={box.id}
                      >
                        <div className="box-card-head">
                          <button
                            type="button"
                            className="box-toggle"
                            onClick={() =>
                              query.trim()
                                ? setQuery("")
                                : toggleBoxExpanded(box.id)
                            }
                            aria-label={
                              isExpanded
                                ? "Свернуть коробку"
                                : "Развернуть коробку"
                            }
                          >
                            {isExpanded ? (
                              <ChevronUp size={16} />
                            ) : (
                              <ChevronDown size={16} />
                            )}
                          </button>
                          <div className="box-icon">
                            <Package size={18} />
                          </div>
                          <div
                            className="box-title"
                            onClick={() =>
                              query.trim()
                                ? setQuery("")
                                : toggleBoxExpanded(box.id)
                            }
                            style={{ cursor: "pointer" }}
                          >
                            <h3>
                              №{box.number} · {box.name}
                            </h3>
                            <small>{box.room}</small>
                          </div>
                          {!isReady && (
                            <span
                              className={`status-pill ${statusClass(box.status)}`}
                            >
                              {box.status}
                            </span>
                          )}
                          {isReady && (
                            <select
                              className={`status-pill ${statusClass(box.status)}`}
                              aria-label="Статус доставки"
                              value={sendStatus}
                              onChange={(e) =>
                                void action(() =>
                                  request(
                                    `/boxes/${box.id}`,
                                    {
                                      method: "PATCH",
                                      body: JSON.stringify({
                                        status: e.target.value,
                                      }),
                                    },
                                    setId,
                                  ),
                                )
                              }
                              style={{
                                border: "none",
                                cursor: "pointer",
                              }}
                            >
                              {sendStatuses.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            className="icon-btn"
                            title="QR-код коробки"
                            aria-label={`QR-код коробки ${box.name}`}
                            onClick={() => setQrModal(box)}
                          >
                            <QrCode size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn box-remove-btn"
                            aria-label={`Удалить коробку ${box.name}`}
                            title="Удалить коробку вместе с вещами"
                            onClick={() => void removeBox(box)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                        {isExpanded && (
                          <>
                            <div className="box-items">
                              {boxItems.map((item) => (
                                <div className="item-row" key={item.id}>
                                  <div className="item-main">
                                    <span
                                      className={`item-dot ${item.packed ? "packed" : ""}`}
                                    />
                                    <div>
                                      <span>{item.name}</span>
                                      <div className="item-tags">
                                        {item.fragile && (
                                          <span className="tag blue">
                                            Хрупкая вещь
                                          </span>
                                        )}
                                        {item.essential && (
                                          <span className="tag green">
                                            Нужна в первый день
                                          </span>
                                        )}
                                        {item.owner && (
                                          <span className="tag">
                                            Чья вещь: {item.owner}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="item-actions">
                                    <button
                                      className="text-btn"
                                      onClick={() => itemForm(box.id, item)}
                                    >
                                      Изменить
                                    </button>
                                    <button
                                      className={`mini-status ${item.packed ? "green" : "yellow"}`}
                                      onClick={() =>
                                        void action(() =>
                                          request(
                                            `/items/${item.id}`,
                                            {
                                              method: "PATCH",
                                              body: JSON.stringify({
                                                packed: !item.packed,
                                              }),
                                            },
                                            setId,
                                          ),
                                        )
                                      }
                                    >
                                      {item.packed
                                        ? "Упаковано"
                                        : "Не упаковано"}
                                    </button>
                                    <button
                                      className="icon-btn item-remove-btn"
                                      aria-label={`Удалить вещь ${item.name}`}
                                      title="Удалить вещь"
                                      onClick={() => void removeItem(item)}
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </div>
                                </div>
                              ))}
                              {boxItems.length === 0 && (
                                <p className="empty-small">
                                  {query
                                    ? "Нет совпадений."
                                    : "В этой коробке пока нет вещей."}
                                </p>
                              )}
                            </div>
                            <div className="box-card-foot">
                              <span>
                                {query ? "Найдено" : "Вещей"}: {boxItems.length}{" "}
                                · {boxItems.filter((i) => i.packed).length}{" "}
                                упаковано
                              </span>
                              <button
                                className="text-btn"
                                onClick={() => {
                                  itemForm(box.id);
                                }}
                              >
                                <Plus size={14} /> Добавить
                              </button>
                            </div>
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {tab === "checklist" && (
              <section className="section-panel">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">КОНТРОЛЬ УПАКОВКИ</p>
                    <h2>Чек-лист</h2>
                    <p className="muted">
                      Слева — вещи, которые уже лежат в коробках. Справа — то,
                      что вы хотите добавить вручную.
                    </p>
                  </div>
                  <button
                    className="primary-btn"
                    onClick={() => setChecklistModal(true)}
                  >
                    <Plus size={16} /> Добавить пункт
                  </button>
                  <div className="big-progress">
                    {items.length
                      ? Math.round((packedCount / items.length) * 100)
                      : 0}
                    %<small>в коробках</small>
                  </div>
                </div>
                <div className="checklist-layout">
                  <article className="content-card">
                    <div className="card-title">
                      <h3>Уже в коробках</h3>
                      <span>
                        {checklistItems.filter((e) => e.packed).length}/
                        {checklistItems.length}
                      </span>
                    </div>
                    {[
                      ...new Set(
                        checklistItems.map(
                          (entry) => entry.room ?? "Без комнаты",
                        ),
                      ),
                    ].map((room) => (
                      <div className="room-block" key={room}>
                        <h4>{room}</h4>
                        {checklistItems
                          .filter((e) => (e.room ?? "Без комнаты") === room)
                          .map((entry) => (
                            <div
                              className={`checklist-row ${entry.packed ? "checklist-packed" : ""}`}
                              key={entry.id}
                            >
                              <input
                                type="checkbox"
                                aria-label={entry.name}
                                checked={entry.packed}
                                onChange={(e) =>
                                  void toggleChecklist(entry, e.target.checked)
                                }
                              />
                              <span className={entry.packed ? "struck" : ""}>
                                {entry.name}
                              </span>
                            </div>
                          ))}
                      </div>
                    ))}
                    {checklistItems.length === 0 && (
                      <p className="empty-small">
                        Пока нет вещей в коробках. Добавьте их во вкладке
                        «Вещи».
                      </p>
                    )}
                  </article>
                  <article className="content-card">
                    <div className="card-title">
                      <h3>Добавить вручную</h3>
                      <span>
                        {manualChecklist.filter((e) => e.packed).length}/
                        {manualChecklist.length}
                      </span>
                    </div>
                    {[
                      ...new Set(
                        manualChecklist.map(
                          (entry) => entry.room ?? "Без комнаты",
                        ),
                      ),
                    ].map((room) => (
                      <div className="room-block" key={room}>
                        <h4>{room}</h4>
                        {manualChecklist
                          .filter((e) => (e.room ?? "Без комнаты") === room)
                          .map((entry) => (
                            <div
                              className={`checklist-row ${entry.packed ? "checklist-packed" : ""}`}
                              key={entry.id}
                            >
                              <input
                                type="checkbox"
                                aria-label={entry.name}
                                checked={entry.packed}
                                onChange={(e) =>
                                  void toggleChecklist(entry, e.target.checked)
                                }
                              />
                              <span className={entry.packed ? "struck" : ""}>
                                {entry.name}
                              </span>
                              <button
                                className="icon-btn"
                                title="Удалить пункт"
                                aria-label={`Удалить ${entry.name}`}
                                onClick={() => void removeChecklistEntry(entry)}
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          ))}
                      </div>
                    ))}
                    {manualChecklist.length === 0 && (
                      <p className="empty-small">
                        Пока нет ручных пунктов. Нажмите «Добавить пункт».
                      </p>
                    )}
                  </article>
                </div>
              </section>
            )}

            {tab === "guides" && (
              <section className="section-panel">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">ПОЛЕЗНЫЕ СОВЕТЫ</p>
                    <h2>Памятки и Заметки</h2>
                    <p className="muted">
                      Полезные подсказки и личные записи для переезда.
                    </p>
                  </div>
                  <div className="inline-actions">
                    <button
                      className="secondary-btn"
                      onClick={() => setGuideModal(true)}
                    >
                      <Plus size={16} /> Добавить памятку
                    </button>
                  </div>
                </div>
                <div className="guides-grid">
                  {guides.map((guide, index) => (
                    <article className="guide-card" key={guide.id}>
                      <div className={`guide-symbol symbol-${index % 4}`}>
                        <Info size={20} />
                      </div>
                      <div className="guide-card-top">
                        <h3>{guide.title}</h3>
                      </div>
                      <p>{guide.content}</p>
                      <div className="guide-card-foot">
                        <button
                          className="icon-btn"
                          title="Удалить памятку"
                          aria-label={`Удалить памятку ${guide.title}`}
                          onClick={() => void removeGuide(guide)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
                <div className="section-heading notes-heading">
                  <div>
                    <p className="eyebrow">ВАШИ ЗАПИСИ</p>
                    <h2>Заметки</h2>
                  </div>
                  <button
                    className="primary-btn"
                    onClick={() => setNoteModal(true)}
                  >
                    <Plus size={16} /> Добавить заметку
                  </button>
                </div>
                <div className="notes-grid">
                  {notes.map((note) => (
                    <article
                      className={`note-card ${note.color === "pink" ? "note-pink" : ""}`}
                      key={note.id}
                    >
                      <div className="note-card-top">
                        <h3>{note.title}</h3>
                        <div className="note-actions">
                          <StickyNote size={17} />
                          <button
                            className="icon-btn"
                            aria-label={`Удалить заметку ${note.title}`}
                            title="Удалить заметку"
                            onClick={() => void removeNote(note)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                      <p>{note.content}</p>
                    </article>
                  ))}
                  {notes.length === 0 && (
                    <p className="empty-small">
                      Пока нет заметок. Создайте первую!
                    </p>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </main>
      <footer className="footer">Relovio · NESTIMS &amp; SoCrazYy</footer>

      {(qrModal || printAll) && (
        <Modal
          title="Этикетки"
          close={() => {
            labels(false);
            setQrModal(null);
          }}
        >
          <div className="printable">
            {(qrModal ? [qrModal] : boxes).map((box) => (
              <article className="label" key={box.id}>
                <img
                  className="qr-image"
                  src={
                    API +
                    "/boxes/" +
                    box.id +
                    "/qr?move=" +
                    setId +
                    "&v=" +
                    box.qr_token
                  }
                  alt={"QR " + box.number}
                />
                <div>
                  <strong>Relovio · №{box.number}</strong>
                  <h3>{box.room}</h3>
                  {items.some((i) => i.box_id === box.id && i.fragile) && (
                    <b>Хрупкое</b>
                  )}
                </div>
              </article>
            ))}
          </div>
          <p className="muted">
            По коду видны номер, комната, статус и хрупкость. Содержимое скрыто.
          </p>
          <div className="tools">
            <button className="primary-btn" onClick={() => window.print()}>
              Печать / PDF
            </button>
            {qrModal && (
              <>
                <a
                  href={"/box/" + qrModal.qr_token}
                  target="_blank"
                  rel="noreferrer"
                >
                  Проверить
                </a>
                <button
                  className="text-btn"
                  onClick={async () => {
                    if (
                      confirm(
                        "Старые этикетки перестанут работать. Заменить код?",
                      ) &&
                      (await save("/boxes/" + qrModal.id + "/rotate", "POST"))
                    )
                      setQrModal(null);
                  }}
                >
                  Заменить QR
                </button>
              </>
            )}
          </div>
        </Modal>
      )}

      {taskModal && (
        <Modal title="Новая задача" close={() => setTaskModal(false)}>
          <form onSubmit={addTask}>
            <Field label="Название задачи">
              <input
                autoFocus
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                maxLength={120}
                placeholder="Например, заказать коробки"
                required
              />
            </Field>
            <Field label="Дедлайн">
              <input
                type="date"
                value={taskDeadline}
                min={today}
                onChange={(e) => setTaskDeadline(e.target.value)}
              />
            </Field>
            <Field label="Этап">
              <select
                value={taskStage}
                onChange={(e) => setTaskStage(e.target.value as Stage)}
              >
                {stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.title}
                  </option>
                ))}
              </select>
            </Field>
            <ModalActions cancel={() => setTaskModal(false)} />
          </form>
        </Modal>
      )}
      {itemModal && (
        <Modal
          title={editing ? "Изменить вещь" : "Новая вещь"}
          close={() => setItemModal(false)}
        >
          <form onSubmit={addItem}>
            <Field label="Название">
              <input
                autoFocus
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                maxLength={120}
                placeholder="Например, настольная лампа"
                required
              />
            </Field>
            <Field label="Коробка">
              <select
                value={itemBox}
                onChange={(e) => setItemBox(e.target.value)}
                required
              >
                {boxes.map((box) => (
                  <option key={box.id} value={box.id}>
                    {box.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Комната">
              <select
                value={itemRoom}
                onChange={(e) => setItemRoom(e.target.value)}
              >
                {[...rooms, "Другая комната"].map((room) => (
                  <option key={room}>{room}</option>
                ))}
              </select>
            </Field>
            {itemRoom === "Другая комната" && (
              <Field label="Название комнаты">
                <input
                  value={customItemRoom}
                  onChange={(e) => setCustomItemRoom(e.target.value)}
                  placeholder="Например, кабинет"
                  required
                />
              </Field>
            )}
            <Field label="Чья вещь (необязательно)">
              <input
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                maxLength={80}
                placeholder="Например, мама, папа, брат"
              />
            </Field>
            <label className="form-check">
              <input
                type="checkbox"
                checked={fragile}
                onChange={(e) => setFragile(e.target.checked)}
              />
              Хрупкая вещь
            </label>
            <label className="form-check">
              <input
                type="checkbox"
                checked={essential}
                onChange={(e) => setEssential(e.target.checked)}
              />
              Нужна в первый день
            </label>
            <ModalActions cancel={() => setItemModal(false)} />
          </form>
        </Modal>
      )}
      {boxModal && (
        <Modal title="Новая коробка" close={() => setBoxModal(false)}>
          <form onSubmit={addBox}>
            <Field label="Название коробки">
              <input
                autoFocus
                value={boxName}
                onChange={(e) => setBoxName(e.target.value)}
                maxLength={80}
                placeholder="Например, Книги"
                required
              />
            </Field>
            <Field label="Комната">
              <select
                value={boxRoom}
                onChange={(e) => setBoxRoom(e.target.value)}
              >
                {rooms.map((room) => (
                  <option key={room}>{room}</option>
                ))}
              </select>
            </Field>
            <ModalActions cancel={() => setBoxModal(false)} />
          </form>
        </Modal>
      )}
      {noteModal && (
        <Modal title="Новая заметка" close={() => setNoteModal(false)}>
          <form onSubmit={addNote}>
            <Field label="Заголовок">
              <input
                autoFocus
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                maxLength={120}
                required
                placeholder="Например, Важные контакты"
              />
            </Field>
            <Field label="Текст">
              <textarea
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                maxLength={3000}
                rows={4}
                placeholder="Запишите то, что важно помнить…"
              />
            </Field>
            <ModalActions cancel={() => setNoteModal(false)} />
          </form>
        </Modal>
      )}
      {guideModal && (
        <Modal title="Новая памятка" close={() => setGuideModal(false)}>
          <form onSubmit={addGuide}>
            <Field label="Заголовок">
              <input
                autoFocus
                value={guideTitle}
                onChange={(e) => setGuideTitle(e.target.value)}
                maxLength={120}
                required
                placeholder="Например, Перед выездом"
              />
            </Field>
            <Field label="Текст памятки">
              <textarea
                value={guideContent}
                onChange={(e) => setGuideContent(e.target.value)}
                maxLength={3000}
                rows={5}
                required
                placeholder="Полезная информация…"
              />
            </Field>
            <ModalActions cancel={() => setGuideModal(false)} />
          </form>
        </Modal>
      )}
      {checklistModal && (
        <Modal
          title="Добавить в чек-лист"
          close={() => setChecklistModal(false)}
        >
          <form onSubmit={addChecklistEntry}>
            <Field label="Название вещи">
              <input
                autoFocus
                value={checklistName}
                onChange={(e) => setChecklistName(e.target.value)}
                maxLength={120}
                required
                placeholder="Например, постельное бельё"
              />
            </Field>
            <Field label="Комната">
              <select
                value={checklistRoom}
                onChange={(e) => setChecklistRoom(e.target.value)}
              >
                {rooms.map((room) => (
                  <option key={room}>{room}</option>
                ))}
              </select>
            </Field>
            <ModalActions cancel={() => setChecklistModal(false)} />
          </form>
        </Modal>
      )}
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: React.ReactNode;
  close: () => void;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [close]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className="modal">
        <div className="modal-head">
          <h2>{title}</h2>
          <button
            className="icon-btn"
            type="button"
            onClick={close}
            aria-label="Закрыть"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
function ModalActions({ cancel }: { cancel: () => void }) {
  return (
    <div className="modal-actions">
      <button type="button" className="secondary-btn" onClick={cancel}>
        Отменить
      </button>
      <button type="submit" className="primary-btn">
        <Check size={16} /> Сохранить
      </button>
    </div>
  );
}
export default App;
