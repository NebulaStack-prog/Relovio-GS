import { useEffect, useState } from "react";
import { ArrowRight, Truck, TriangleAlert } from "lucide-react";
import { request } from "./api";
import App from "./App";

import { Brand } from "./Brand";

function Delivery({ token }: { token: string }) {
  const [label, set] = useState<{
    room: string;
    status: string;
    fragile: boolean;
    number: number;
  }>();
  const [error, fail] = useState("");
  useEffect(() => {
    request<NonNullable<typeof label>>("/labels/" + encodeURIComponent(token))
      .then(set)
      .catch((e) => fail(e.message));
  }, [token]);
  return (
    <main className="delivery">
      <Brand />
      {label ? (
        <>
          <p className="eyebrow">КОРОБКА № {label.number}</p>
          <h1>{label.room}</h1>
          <p>
            <Truck /> {label.status}
          </p>
          {label.fragile && (
            <strong>
              <TriangleAlert /> Осторожно, хрупкое
            </strong>
          )}
        </>
      ) : (
        <p>{error || "Проверяем этикетку…"}</p>
      )}
      <a href="/">Мои переезды</a>
    </main>
  );
}

export default function Entry() {
  const token = location.pathname.match(/^\/box\/([^/]+)$/)?.[1];
  const [user, set] = useState<string | null>(null);
  const [create, toggle] = useState(false);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    if (!token)
      request<{ login: string }>("/me")
        .then((r) => set(r.login))
        .catch(() => set(""));
  }, [token]);
  if (token) return <Delivery token={token} />;
  if (user === null)
    return (
      <div className="delivery">
        <Brand />
      </div>
    );
  if (user) return <App login={user} />;
  return (
    <main className="entry">
      <section className="scene">
        <Brand />
        <div>
          <p className="eyebrow">ПЛАНИРОВЩИК ПЕРЕЕЗДА</p>
          <h1>
            Каждая вещь
            <br />
            на своём месте.
          </h1>
          <p>
            Планируйте дела, маркируйте коробки и находите нужное после
            переезда.
          </p>
        </div>
        <img src="/moving.svg" alt="" />
      </section>
      <section className="gate">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            fail("");
            try {
              const r = await request<{ login: string }>(
                create ? "/register" : "/login",
                {
                  method: "POST",
                  body: JSON.stringify(
                    Object.fromEntries(new FormData(e.currentTarget)),
                  ),
                },
              );
              set(r.login);
            } catch (e) {
              fail(e instanceof Error ? e.message : "Не удалось войти");
            } finally {
              wait(false);
            }
          }}
        >
          <p className="eyebrow">RELOVIO / NESTIMS</p>
          <h2>{create ? "Создайте аккаунт" : "Вход в Relovio"}</h2>
          <label className="field">
            <span>Логин</span>
            <input
              name="login"
              autoComplete="username"
              required
              pattern="[a-zA-Z0-9_.\-]{3,48}"
              placeholder="Например, misha"
            />
            {create && (
              <small>3–48 знаков. Латиница, цифры, точка, дефис или _</small>
            )}
          </label>
          <label className="field">
            <span>Пароль</span>
            <input
              name="password"
              autoComplete={create ? "new-password" : "current-password"}
              type="password"
              required
              minLength={10}
              maxLength={128}
              placeholder="От 10 символов"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary-btn" disabled={busy}>
            {create ? "Создать аккаунт" : "Войти"}
            <ArrowRight size={18} />
          </button>
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              toggle(!create);
              fail("");
            }}
          >
            {create ? "Уже есть аккаунт? Войти" : "Зарегистрироваться"}
          </button>
        </form>
      </section>
    </main>
  );
}
