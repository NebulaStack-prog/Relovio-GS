# Relovio · NESTIMS

Планировщик переезда для семьи. Составляйте списки задач, распределяйте вещи по коробкам и отмечайте, что уже упаковано.

**Для запуска версии 0.2 выберите ветку [relovio-0.2](https://github.com/NebulaStack-prog/Relovio-GS/tree/relovio-0.2).** В ней есть регистрация, бюджет, печать этикеток и скрипт `start.ps1`. Если вы уже скачали проект, версию можно проверить в `frontend/package.json`.

## 🚀 Relovio 0.2 · Запуск в Windows

Установите Git, Python 3.12 с командой `py` и Node.js 24 с npm. Для первого запуска откройте PowerShell и выполните

~~~powershell
git clone --branch relovio-0.2 https://github.com/NebulaStack-prog/Relovio-GS.git Relovio-02
cd Relovio-02
.\start.ps1
~~~

Если версия 0.2 уже скачана, выполните только `.\start.ps1` из корня проекта.

Скрипт установит зависимости, соберёт интерфейс и запустит приложение на [127.0.0.1:8000](http://127.0.0.1:8000). Для остановки нажмите Ctrl+C. Повторный запуск без пересборки из корня

~~~powershell
cd backend
$env:PUBLIC_URL = "http://127.0.0.1:8000"
.\.venv\Scripts\python.exe -m uvicorn app.main:app
~~~

При первом входе зарегистрируйтесь и создайте переезд. В «Бюджете» задайте дату и лимит, во «Вещах» создайте коробку и добавьте вещи.

<details>
<summary><strong>Relovio 0.1 · Запуск старой версии из двух терминалов</strong></summary>

В версии 0.1 нет регистрации и скрипта `start.ps1`. Для запуска нужны Python 3.12 и Node.js 24 с npm. Откройте два терминала в корне проекта.

В первом запустите API.

~~~powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
~~~

В Linux и macOS используйте `python3` вместо `py -3.12` и `.venv/bin/python` вместо `.\.venv\Scripts\python.exe`.

Во втором запустите интерфейс.

~~~bash
cd frontend
npm ci
npm run dev
~~~

Откройте [localhost:5173](http://localhost:5173) и выберите сохранённый план или создайте новый. [Документация API](http://127.0.0.1:8000/docs) доступна после запуска сервера.

</details>

<details>
<summary><strong>Relovio 0.2 · Docker, разработка, перенос данных и QR</strong></summary>

## Docker Compose

~~~sh
docker compose up --build
~~~

Откройте [localhost:8000](http://localhost:8000). Данные сохраняются в томе relovio-data. Порт по умолчанию доступен только на этом компьютере.

## Разработка

Python 3.12, FastAPI, SQLite, React, TypeScript, Vite. В первом терминале

~~~sh
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt pytest httpx
python -m pytest -q
python -m uvicorn app.main:app --reload
~~~

Во втором терминале

~~~sh
cd frontend
npm ci
npm run dev
~~~

Откройте [localhost:5173](http://localhost:5173). Vite передаёт запросы /api на порт 8000. Для проверки готовой сборки выполните npm run build и перезапустите API с PUBLIC_URL=http://127.0.0.1:8000. Сервер ищет frontend/dist при запуске.

## Данные и переход с прошлой версии

Приложение хранит аккаунты, сессии, отдельный JSON-документ каждого переезда и публичные данные этикеток в SQLite. Путь задаётся RELOVIO_DB и по умолчанию равен backend/data/relovio.sqlite3 при запуске из backend. Для резервного копирования остановите сервер и скопируйте всю папку data.

Старый moving_data.json автоматически не загружается. Сохраните копию исходного файла. Зарегистрируйте отдельный пустой аккаунт, остановите сервер и из backend выполните команду, подставив логин и путь к исходному файлу.

~~~powershell
.\.venv\Scripts\python.exe -m app.import_legacy .\app\moving_data.json your_login
~~~

Команда запросит пароль и перенесёт все переезды из файла в один аккаунт. Используйте её только для собственных данных. При ошибке транзакция отменяется. Исходный файл сохраняется. После импорта распечатайте новые этикетки.

## QR и приватность

Откройте значок QR для одной коробки или «Этикетки» для всех. В диалоге печати выберите A4 или сохранение в PDF. Любой, кто получил ссылку, видит номер, комнату, статус и признак хрупкости. Не указывайте личные данные в названии комнаты. Кнопка «Заменить QR» отзывает старую ссылку.

Адрес в QR задаёт PUBLIC_URL. По умолчанию в режиме разработки это http://localhost:5173. Для сканирования с другого устройства нужен доступный ему адрес сервиса. Настройте его до печати. Адрес localhost на телефоне ведёт на сам телефон.

## Ограничения беты

Один владелец на переезд. Приглашения, восстановление пароля и офлайн-синхронизация пока отсутствуют. Для публичного запуска настройте HTTPS с соответствующим PUBLIC_URL, ограничения частоты входа и регистрации, резервное копирование и контроль доступа к журналам. В журналах запросов могут быть ссылки этикеток.

API использует HttpOnly cookie и заголовок X-Relovio со значением 1 для изменений. Для операций внутри переезда нужен X-Set-Id. Изображения этикеток используют параметр move. Спецификация API доступна по /docs.

</details>

> NESTIMS – we are looking for solutions.

© NESTIMS & SoCrazYy
