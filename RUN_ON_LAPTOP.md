# Run the Inventory Management Software on Your Laptop (Windows)

This is the full inventory software code, made to run on your own laptop.
No ZIP, full English. Your shop data is saved on your laptop in a local
SQLite database file (`data/inventory.db`), created automatically.

## 1. Install Node.js (one time only)

1. Go to https://nodejs.org
2. Download the **LTS** version for Windows (Node 22 or 24).
3. Install it with the normal Next → Next → Finish steps.
4. Check it worked: open **Command Prompt** or **PowerShell** and type:

```bat
node --version
npm --version
```

You should see version numbers like `v22.x.x` or `v24.x.x`.
Node must be **22.5 or newer** (the app uses Node's built-in SQLite).

## 2. Open a terminal in this folder

1. Open this folder (`inventory-management-laptop`) in File Explorer.
2. Click the address bar, type `powershell`, and press Enter.
   A blue PowerShell window opens inside this folder.

## 3. Install the packages (first time only)

```bat
npm install
```

This downloads React, Vite, Express and the other packages.
It can take 1-3 minutes. You only do this once.

## 4. Start the software

```bat
npm run dev
```

Wait until you see lines like:

```text
[client]   Local:   http://localhost:5173/
[server] Inventory server running at http://localhost:3001
```

## 5. Open it in your browser

Open Chrome/Edge and go to:

```text
http://localhost:5173
```

## 6. Login PINs (demo)

| Role    | PIN  | Access                                  |
|---------|------|-----------------------------------------|
| Owner   | 1234 | Full access                             |
| Cashier | 1111 | Billing and viewing stock only          |

First time: login as **Owner (1234)**, then load the demo data from the
dashboard if the shop is empty. You will see demo products like Ponni Rice.
Create a bill and watch the stock reduce immediately.

**Change these PINs before using the software for a real shop:**
Operations → Staff Login, or copy `.env.example` to `.env` and edit
`OWNER_PIN` / `CASHIER_PIN` before first run.

## 7. Stop the software

Click the PowerShell window and press **Ctrl + C**.
Your data stays saved in `data/inventory.db`. Next time, just run
`npm run dev` again (no need for `npm install` again).

## Alternative: single-server mode

```bat
npm start
```

This builds the frontend and serves everything from one server.
Open **http://localhost:3001** in the browser.

## Troubleshooting

**"npm is not recognized" / "node is not recognized"**
Node.js is not installed, or PowerShell was opened before installing.
Install Node LTS from https://nodejs.org, close PowerShell, open it again.

**Port already in use (EADDRINUSE / "Port 5173 is in use")**
Another copy is already running. Close the other PowerShell window
(Ctrl + C), or check if the app is already open at
http://localhost:5173. To use a different API port, copy `.env.example`
to `.env` and change `PORT=3002`, then also update the proxy port in
`vite.config.ts`.

**Node version too old ("node:sqlite" error)**
Update Node to the latest LTS (22 or 24) from https://nodejs.org.

**Page is blank or login fails**
Make sure `npm run dev` is still running in PowerShell and shows both
the client (5173) and server (3001) lines. Refresh the browser page.
Demo PINs are Owner `1234`, Cashier `1111` unless you changed them.

**Start again with a clean database**
Stop the server (Ctrl + C), delete the `data` folder, and run
`npm run dev` again. All shop data will be deleted, so only do this
for demo/testing.

## Honest limits of the laptop version

- **Vision AI photo scan is not configured locally.** Supplier bill photo,
  product photo and shelf photo actions return a clear message saying so.
  Manual entry, barcode entry, billing, stock, credit book, reports and
  the AI Assistant / Smart Insights (calculated from your shop data in the
  app) all work fully.
- **Demo PINs** (1234 / 1111) are for testing. Change them before real
  shop use.
- This runs on your laptop only. Other phones/computers cannot open it
  unless you deploy it to a server later - `ARCHITECTURE.md` shows where
  a developer plugs in the real production stack.
- Data backup: use Operations → Backup in the app, and/or copy the
  `data/inventory.db` file to a safe place.


## Install on mobile (app icon on home screen)

After `npm start`, open the software on the phone browser (same Wi-Fi,
using the laptop's address) or on any HTTPS hosting of this build:

- **Android / Chrome:** tap **Install App** in the banner, or Chrome menu →
  **Install app**.
- **iPhone / Safari:** tap **Share → Add to Home Screen**.

A **StockPro** icon appears on the home screen and opens full-screen like
an app. Live stock/billing data still comes from the server, so the laptop
(or hosting) must be running and reachable; offline shows a clear offline
message instead of old data.
