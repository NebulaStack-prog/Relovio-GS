import { useState } from "react";
import { Trash2 } from "lucide-react";
export type Expense = { id: string; title: string; amount: number };
export const money = (n: number) => n.toLocaleString("ru-RU") + " ₽";
export function Finance({
  budget,
  day,
  expenses,
  save,
}: {
  budget: number;
  day: string;
  expenses: Expense[];
  save: (path: string, method: string, body?: object) => Promise<boolean>;
}) {
  const [pending, set] = useState(false);
  const sum = expenses.reduce((s, e) => s + e.amount, 0);
  return (
    <section className="section-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">ДАТА И БЮДЖЕТ</p>
          <h2>Потрачено {money(sum)}</h2>
          <p className="muted">
            {budget
              ? (sum > budget ? "Сверх бюджета " : "Осталось ") +
                money(Math.abs(budget - sum))
              : "Укажите лимит расходов"}
          </p>
        </div>
      </div>
      <form
        className="rowform"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          set(true);
          await save("/plan", "PATCH", {
            day: d.get("day") || null,
            budget: Number(d.get("budget")),
          });
          set(false);
        }}
      >
        <label className="field">
          <span>Дата переезда</span>
          <input type="date" name="day" defaultValue={day} />
        </label>
        <label className="field">
          <span>Бюджет, ₽</span>
          <input
            type="number"
            min="0"
            max="1000000000"
            required
            name="budget"
            defaultValue={budget}
          />
        </label>
        <button className="secondary-btn" disabled={pending}>
          Сохранить план
        </button>
      </form>
      <form
        className="rowform"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget,
            d = new FormData(form);
          set(true);
          if (
            await save("/expenses", "POST", {
              title: d.get("title"),
              amount: Number(d.get("amount")),
            })
          )
            form.reset();
          set(false);
        }}
      >
        <label className="field">
          <span>Название расхода</span>
          <input
            name="title"
            placeholder="Например, перевозка"
            maxLength={100}
            required
          />
        </label>
        <label className="field">
          <span>Сумма, ₽</span>
          <input
            type="number"
            min="1"
            max="1000000000"
            name="amount"
            required
          />
        </label>
        <button className="primary-btn" disabled={pending}>
          Добавить расход
        </button>
      </form>
      {expenses.map((e) => (
        <div className="expense" key={e.id}>
          <span>{e.title}</span>
          <b>{money(e.amount)}</b>
          <button
            className="icon-btn"
            aria-label={"Удалить " + e.title}
            onClick={() =>
              confirm("Удалить расход?") &&
              void save("/expenses/" + e.id, "DELETE")
            }
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
    </section>
  );
}
