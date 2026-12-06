# TestDeck v0.2: open-source manual test case management

React + Tailwind (client) · Express (server) · PostgreSQL (view it in pgAdmin). No Docker.

## Run it (Windows, macOS or Linux)
1. Install **Node 20+** and **PostgreSQL 16** (include pgAdmin). Make PostgreSQL listen on **port 5433**
   (installer: set the port; or edit `port` in `postgresql.conf` and restart the service).
2. In `server/`: copy `.env.example` to `.env` and put your `postgres` password in it.
3. Start the server (creates the database and all tables by itself):

       cd server
       npm install
       npm start

4. Start the screens, in a second window:

       cd client
       npm install
       npm run dev          # open http://localhost:5173

   Or run `npm run build` in `client/`, restart the server, and use http://localhost:4000 only.
5. Optional sample data: `cd server && npm run seed`

**pgAdmin:** register a server with host `localhost`, port `5433`, user `postgres`. The database is `testdeck`.
Every schema change is a numbered file in `db/migrations/` that the server applies on start. Add a file
`002_something.sql` to change the schema; refresh pgAdmin to see it.

If you ran v0.1 on port 5433 first, set `PGDATABASE=testdeck2` in `.env` (v0.1 tables use the same names).

## Roles (demo login: any user id, pick a role, no password)
| Role | Can do |
|---|---|
| Admin | everything, including delete, and the company name (Settings tab) |
| Create | add / edit / delete test cases, modules, applications' content (no delete of modules) |
| Sprints | create sprints and cycles; no delete |
| Execute | run test cases inside cycles (results, actual text, screenshots) |
| Read only | view everything, change nothing |

The login is a stand-in: roles are enforced by the API but the user id is not verified. Do not expose this to a network.

## Audit
Each table has a matching `<table>_audit` table (for example `test_cases_audit`) filled by a database trigger with
the action, old row, new row, user id and time.

## Excel
Test Cases page: **Export Excel**, **Template**, **Import Excel**. One row per step. A row with a Description starts a
new test case; the rows under it with an empty Description are its further steps. Module Path looks like `Inventory > Stock`;
missing applications and modules are created. Import always adds new cases (TC ID is ignored), and imports nothing if any row has an error. Attachments are not included.

## Known limits
- Files of deleted test cases/steps stay in `server/uploads`.
- Past results show the test case's current text, not the text at run time.
- Attachment files can be opened without logging in (needed for image previews).
