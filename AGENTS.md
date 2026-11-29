# Repository Guidelines

## Project Structure & Module Organization

`server.js` starts the Express app, serves `public/`, and mounts the API routers in `routes/`. Keep HTTP request and response handling in `routes/`; put billing, inventory, khata, reporting, and invoice logic in `lib/`. The browser UI is `public/index.html`, `public/css/style.css`, and `public/js/app.js`. `config.js` holds shop settings, GST slabs, coupons, and the port. `lib/store.js` reads and writes the tracked `data/db.json`; local order operations can change that file. See `docs/architecture.svg` for the main paths. There is currently no test directory.

## Build, Test, and Development Commands

- `npm ci` installs the versions in `package-lock.json` into a clean `node_modules/`.
- `npm start` runs `node server.js`; open `http://localhost:3000`.
- In PowerShell, `$env:PORT = 3001; npm start` uses another port.

There is no build step. `npm test` is a placeholder that exits with an error, so it is not a validation command yet.

## Coding Style & Naming Conventions

Follow the existing CommonJS JavaScript style: `require`, `module.exports` or `exports`, `var`, semicolons, and two-space indentation. Use lower camel case for functions and variables (`computeTotals`, `customerId`) and lowercase filenames (`inventory.js`, `orders.js`). Keep browser code framework-free and use the existing `/api` route pattern. No formatter or linter is configured.

## Testing Guidelines

No automated framework or coverage threshold is configured. For changes, run the app and manually check the affected UI flow and API response, including an error case. For order changes, verify stock, totals, and any khata balance in a disposable copy of `data/db.json`; restore the original data before committing. If adding automated tests, use descriptive `*.test.js` names and add a working `npm test` script.

## Commit & Pull Request Guidelines

Recent commits use short, lowercase, feature-focused subjects (for example, `customer khata credit ledger and order cancellation`). No formal commit convention is evident. In pull requests, describe the behavior changed, affected routes or modules, and verification performed. Link a relevant issue when one exists; include screenshots for visible UI changes. Call out any intentional change to `data/db.json` or `config.js`.
