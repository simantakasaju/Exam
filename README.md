# NCIT Institutional Intelligence Portal — MongoDB Atlas Edition

A Node.js + Express + MongoDB Atlas institutional student-record portal. The supplied portal archive was already a MongoDB-based application; this update keeps that architecture and upgrades the executive dashboard, themes, responsive layout and analytics.

## What's included in this update

- MongoDB Atlas through Mongoose for student records, administrators, audit events, import history and sessions.
- Executive dashboard filters for department, faculty, batch, curriculum and academic level. KPI cards, charts and insights refresh together.
- Interactive Chart.js visualizations: click a department, faculty, batch or curriculum chart segment to filter the executive dashboard.
- Additional charts for academic-level and gender composition. These appear only when those fields have actual populated values.
- Light/dark theme switch with the preference saved in browser local storage.
- Responsive desktop, tablet and mobile layout, including a collapsible mobile navigation panel.
- CSV imports with duplicate checks against CRN, ERN, registration number and a fallback identity combination; re-uploading a file does not re-import matching records.
- Student directory, search, individual deletion, selected-record deletion and a confirmation-protected flush-all action.
- Data-quality checks, missing-field coverage, duplicate-identifier checks, import history and audit events.

## Data interpretation and current source dataset

The bundled `private/initial_students.csv` contains 6,807 source rows. Its headers are:

`crn, ern, student_name, registration_number, batch, curriculum, faculty, department, source_sheet, source_file`

There are no populated `gender` or `academic_level` columns in this source CSV. The application therefore does not infer gender or academic level from student names, programmes or other fields. Those charts show a clear unavailable-state until the user imports explicit values in columns named `Gender` and `Academic Level` (or recognized aliases).

`department` preserves the source department/programme grouping from the source data; `faculty` remains a separate supplied field. Source rows are not automatically verified unique individuals. The seed route imports the 6,807 rows as supplied; later CSV uploads use duplicate checks to reduce repeat imports.

## NCIT branding asset

`public/assets/ncit-mark.svg` is a compact vector crest-style portal mark based on the NCIT emblem's official visual description in NCIT's published materials (geometric blue crest, globe and 2001). It is a simplified redraw for the portal, not a pixel-identical copy of the institution's high-resolution master logo. Replace this SVG with an approved original logo file if NCIT supplies one for internal systems.

Official reference: https://ncit.edu.np/

## Requirements

- Windows 10/11, Linux or macOS
- Node.js 20 LTS or newer
- MongoDB Atlas account (or a local MongoDB server)
- Internet access for `npm install` and Chart.js CDN / Google Fonts when online

## 1. Configure MongoDB Atlas

1. Visit https://www.mongodb.com/atlas and create or sign in to an Atlas account.
2. Create a cluster (the free tier, if offered, is sufficient for initial testing).
3. Under **Database Access**, create a database user and a strong password. This is not your Atlas website login.
4. Under **Network Access**, allow your current public IP. For temporary local testing only, `0.0.0.0/0` allows access from anywhere; do not use that setting for production.
5. Open **Database → Connect → Drivers**, select Node.js, and copy the connection string.
6. Replace `<password>` with the database user's password. URL-encode special characters in the password.

The application uses database name `ncit_intelligence` by default. Collections are created automatically.

## 2. Run on Windows

1. Extract the ZIP to a folder such as `C:\NCIT\ncit-institutional-intelligence`.
2. Install Node.js 20 LTS or newer from https://nodejs.org/ and enable **Add to PATH**.
3. Copy `.env.example` and rename the copy to `.env` (make sure it is not `.env.txt`).
4. Open `.env` and set:
   - `MONGODB_URI` — your Atlas connection string
   - `DB_NAME=ncit_intelligence`
   - `SESSION_SECRET` — a random secret of at least 32 characters
   - `PORT=3000`
   - `NODE_ENV=development`
5. Open Command Prompt in the project folder and run:

   ```bat
   npm install
   npm start
   ```

6. Visit http://localhost:3000/setup and create the first administrator using a password of at least 12 characters.
7. Sign in at http://localhost:3000/login.

Keep the terminal open while using the portal. Press Ctrl+C to stop the server.

## 3. Import the bundled source dataset

After signing in, visit http://localhost:3000/seed once. This route imports `private/initial_students.csv` only if the Student collection is empty. Check the dashboard and directory after import. The route refuses to run when records already exist.

For a production deployment, remove or disable the `/seed` route in `server.js` after the initial import and keep the CSV backup in a secure location.

## 4. Import later data

Open **CSV Import** and upload a CSV file. Recognized fields include:

- Student identifiers: CRN, ERN, Registration Number
- Student details: Name / Student Name / Full Name, Batch, Curriculum, Faculty, Department
- Optional explicit analysis fields: Academic Level, Gender

The importer accepts comma, semicolon, tab or pipe delimiters. Existing CRN, ERN or registration numbers are skipped. When those identifiers are absent, a fallback combination of student name, batch, curriculum, faculty and department is checked. Duplicate rows within the same upload are also skipped.

Keep a backup of the source file and verify the import summary before deleting or replacing records.

## 5. Dashboard interactions

- Use the five executive filters to narrow the displayed records.
- All KPI values, visualizations and executive insights update together.
- Click a bar or chart segment in department, faculty, batch or curriculum visualizations to apply that value as a filter.
- Use **Reset filters** to return to the complete dataset.
- Use the theme control in the top bar to switch between light and dark mode. The preference is stored in the current browser.
- Use Advanced Analytics for the full distribution, stacked comparison and data-quality charts.

## 6. Record management and destructive actions

- Search and delete individual students or selected records from **Manage Records**.
- Flush every student record only after typing `DELETE ALL STUDENTS` and confirming the browser warning.
- Flush deletes student documents and linked profile/result documents. It retains administrator accounts, import history and audit logs.
- Deletion is permanent. Take an Atlas snapshot or export before destructive operations.

## Security and deployment

- Never share `.env` or your MongoDB connection string.
- `.env` is excluded from the deliverable and ignored by Git; create your own local copy from `.env.example`.
- Use a restricted Atlas IP allowlist, a strong unique database password, HTTPS and production-grade hosting before exposing the portal outside a trusted local network.
- Set `NODE_ENV=production` behind HTTPS so the session cookie is marked Secure.
- The setup route only permits the first administrator. Implement staff accounts and role permissions before broad institutional deployment.
- Chart.js and Google Fonts use CDNs; the portal's data routes and theme switch are local, but charts and web fonts need internet access unless you host those assets locally.

## Troubleshooting

- `MONGODB_URI is missing`: create `.env` in the project root and configure the Atlas URI.
- `bad auth`: check the Atlas database username/password, not your Atlas website login. URL-encode special password characters such as `@`, `#`, `/` and `:`.
- `IP not allowed`: add your current public IP in Atlas Network Access.
- `npm is not recognized`: reinstall Node.js and enable Add to PATH, then reopen Command Prompt.
- `Could not detect student name`: use a `Name`, `Student Name`, `Full Name` or `Name of Student` header.
- Port already in use: change `PORT=3001` in `.env` and visit http://localhost:3001.

## Pokhara University SGPA & CGPA calculator

The authenticated portal includes a separate **SGPA & CGPA Calculator** page at `/gpa-calculator`. Users can choose undergraduate or graduate grading, add any number of semesters, add/remove subjects, enter each subject's credit hours and letter grade, and see semester SGPA plus overall credit-weighted CGPA update immediately. The calculator runs in the browser and does not write grades or personal academic results into the NCIT student database.

The grade-point values follow Pokhara University's published grading system. SGPA is semester honour points divided by semester credits; CGPA is total honour points across entered semesters divided by total credits across those semesters. It is an unofficial estimate; the official PU transcript remains authoritative.


## Deploy to Vercel

This repository includes a Vercel serverless entry point (`api/index.js`) for the Express application.

1. In Vercel, import this GitHub repository.
2. Set the project Root Directory to the folder containing `package.json` (the repository root if the project files are at the root).
3. Use the default Node.js build settings; no custom build command is required.
4. Add `MONGODB_URI`, `DB_NAME=ncit_intelligence`, `SESSION_SECRET` (at least 32 characters), and `NODE_ENV=production` in Vercel Project Settings → Environment Variables. Apply them to Production, Preview and Development as needed.
5. In MongoDB Atlas → Network Access, allow connections from Vercel. For initial connectivity testing, Atlas may require `0.0.0.0/0`; this permits access from all IPs, so use it only with a strong database password and review a more restrictive network strategy for production.
6. Redeploy after changing environment variables or code.

The Vercel adapter avoids starting a persistent `app.listen()` server during function initialization, connects to MongoDB on demand, reuses the connection while the function remains warm, and keeps CSV uploads in memory rather than writing to the read-only application directory. The bundled seed CSV is included in the serverless function for the authenticated `/seed` route.

After deployment, open `/setup` only if no administrator account exists; otherwise use `/login`. Keep the `SESSION_SECRET` stable between deployments so existing sessions remain valid until they expire.
