# Relovio · NESTIMS

Relovio helps families plan a move, organize belongings by box, and track what’s packed. The app interface is in Russian.

## 🚀 Getting Started with Relovio 0.2 (Windows)

Use the [relovio-0.2 branch](https://github.com/NebulaStack-prog/Relovio-GS/tree/relovio-0.2) for user accounts, budgeting, printable QR labels, and the Windows launch script. If you already have a copy, check the version in `frontend/package.json`.

### 1. Install the prerequisites

You’ll need Git, Python 3.12 with the `py` launcher, and Node.js 24 with npm.

### 2. Clone and run the app

Open PowerShell and run the following commands. If you already have version 0.2, run only `.\start.ps1` from the project root.

~~~powershell
git clone --branch relovio-0.2 https://github.com/NebulaStack-prog/Relovio-GS.git Relovio-02
cd Relovio-02
.\start.ps1
~~~

The script installs dependencies, builds the frontend, and starts the server. Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser. Press Ctrl+C in PowerShell to stop the server.

### 3. Create your first move

Register an account and create a moving plan. Set your moving date and spending limit in the budget tab. Open the inventory tab to create your first box and add items.

### Restart without rebuilding

After the first successful build, you can restart the server from the project root.

~~~powershell
cd backend
$env:PUBLIC_URL = "http://127.0.0.1:8000"
.\.venv\Scripts\python.exe -m uvicorn app.main:app
~~~

<details>
<summary><strong>Relovio 0.1 · Local development in two terminals</strong></summary>

Version 0.1 has no account registration or `start.ps1` script. Use Python 3.12 and Node.js 24 with npm. Open two terminals in the project root.

### Backend setup

Start the FastAPI server in the first terminal.

~~~powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
~~~

On Linux and macOS, use `python3` in place of `py -3.12` and `.venv/bin/python` in place of `.\.venv\Scripts\python.exe`.

### Frontend setup

Start the development server in the second terminal.

~~~bash
cd frontend
npm ci
npm run dev
~~~

Open [http://localhost:5173](http://localhost:5173) and select a saved plan or create a new one. The [interactive API documentation](http://127.0.0.1:8000/docs) is available while the backend is running.

</details>

<details>
<summary><strong>Relovio 0.2 · Docker, development, data migration, and QR labels</strong></summary>

### Docker Compose

Run this command from the project root.

~~~sh
docker compose up --build
~~~

Open [http://localhost:8000](http://localhost:8000). Docker stores your data in the `relovio-data` volume. By default, only the host computer can access the port.

### Local development

The backend uses Python 3.12, FastAPI, and SQLite. The frontend uses React, TypeScript, and Vite.

Open two terminals in the project root. In the first terminal, set up the backend, run the tests, and start the API. These commands use a Linux or macOS shell.

~~~sh
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt pytest httpx
python -m pytest -q
python -m uvicorn app.main:app --reload
~~~

In the second terminal, start Vite.

~~~sh
cd frontend
npm ci
npm run dev
~~~

Open [http://localhost:5173](http://localhost:5173). Vite forwards `/api` requests to port 8000.

To test the production build, run `npm run build` in `frontend`. Set `PUBLIC_URL=http://127.0.0.1:8000` in the backend environment and restart the API. The server checks for `frontend/dist` at startup.

### Data and backups

SQLite stores accounts, sessions, one JSON document per move, and public label details. Set `RELOVIO_DB` to change the database location. When you start the server from `backend`, the default database is `backend/data/relovio.sqlite3`.

To make a backup, stop the server and copy the entire `data` directory.

### Importing data from version 0.1

Relovio does not automatically import `moving_data.json`. Back up the original file, register an empty account, and stop the server. From `backend`, run the following PowerShell command with your file path and username.

~~~powershell
.\.venv\Scripts\python.exe -m app.import_legacy .\app\moving_data.json your_login
~~~

The importer prompts for your password and transfers all moves in the file to one account. Only import your own data. If the import fails, the transaction rolls back. The original file stays intact. Print new labels after importing.

### QR labels and privacy

Select the QR icon on a box to print one label, or use the labels button to print all of them. Choose A4 paper or save as PDF.

Anyone with the link can see the box number, destination room, delivery status, and fragile flag. Keep personal details out of room names. Replacing a QR code revokes the old link.

Set `PUBLIC_URL` **before printing**. The development default is `http://localhost:5173`. To scan labels from a phone, use a server address the phone can reach. On a phone, `localhost` points to the phone itself.

### Beta limitations

Each move has one owner. Invitations, password recovery, and offline sync are not available yet.

Before public deployment, configure HTTPS and a matching `PUBLIC_URL`, rate limits for login and registration, backups, and access controls for request logs. Logs may contain label links.

### API

The API uses an HttpOnly session cookie. Send `X-Relovio: 1` with requests that change data. For operations within a move, include the `X-Set-Id` header. Label images use the `move` query parameter. See `/docs` for the API reference.

</details>

> NESTIMS – we are looking for solutions.

© NESTIMS & SoCrazYy
