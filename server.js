require('dotenv').config();
const express = require('express');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const { parse } = require('csv-parse/sync');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
app.set('trust proxy', 1); // Vercel terminates HTTPS at its proxy.
const DB_NAME = process.env.DB_NAME || 'ncit_intelligence';
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is missing. Copy .env.example to .env and configure MongoDB Atlas.');
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) throw new Error('Set SESSION_SECRET to a random value of at least 32 characters.');

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

const StudentSchema = new mongoose.Schema({
  crn: { type: String, trim: true, default: '' },
  ern: { type: String, trim: true, default: '' },
  student_name: { type: String, trim: true, default: '' },
  registration_number: { type: String, trim: true, default: '' },
  batch: { type: String, trim: true, default: '' },
  curriculum: { type: String, trim: true, default: '' },
  faculty: { type: String, trim: true, default: '' },
  department: { type: String, trim: true, default: '' },
  academic_level: { type: String, trim: true, default: '' },
  gender: { type: String, trim: true, default: '' },
  source_sheet: { type: String, default: '' },
  source_file: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
}, { strict: true });
StudentSchema.index({ student_name: 1 });
StudentSchema.index({ crn: 1 });
StudentSchema.index({ ern: 1 });
StudentSchema.index({ registration_number: 1 });
StudentSchema.index({ department: 1, faculty: 1, batch: 1, curriculum: 1 });
StudentSchema.index({ academic_level: 1, gender: 1 });

const User = mongoose.model('User', new mongoose.Schema({
  username: { type: String, unique: true }, password_hash: String,
  role: { type: String, default: 'admin' }, createdAt: { type: Date, default: Date.now }
}));
const Student = mongoose.model('Student', StudentSchema);
const ImportBatch = mongoose.model('ImportBatch', new mongoose.Schema({
  filename: String, total_rows: Number, imported_rows: Number, skipped_rows: Number,
  duplicates: Number, imported_by: String, createdAt: { type: Date, default: Date.now }
}));
const Audit = mongoose.model('Audit', new mongoose.Schema({ username: String, action: String, details: String, createdAt: { type: Date, default: Date.now } }));
const Profile = mongoose.model('StudentProfile', new mongoose.Schema({ student_id: { type: mongoose.Schema.Types.ObjectId, index: true }, data: mongoose.Schema.Types.Mixed }));
const Result = mongoose.model('StudentResult', new mongoose.Schema({ student_id: { type: mongoose.Schema.Types.ObjectId, index: true }, data: mongoose.Schema.Types.Mixed }));

// Connect lazily and reuse the connection across warm Vercel function invocations.
let mongoConnectionPromise;
async function ensureMongoConnection() {
  if (mongoose.connection.readyState === 1) return;
  if (!mongoConnectionPromise) {
    mongoConnectionPromise = mongoose.connect(process.env.MONGODB_URI, { dbName: DB_NAME })
      .catch(err => { mongoConnectionPromise = null; throw err; });
  }
  await mongoConnectionPromise;
}
app.use((req, res, next) => {
  ensureMongoConnection().then(() => next()).catch(next);
});

app.use(session({
  secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: process.env.MONGODB_URI, dbName: DB_NAME, collectionName: 'sessions' }),
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 }
}));
app.use((req, res, next) => {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('hex');
  res.locals.csrf = req.session.csrf; res.locals.user = req.session.user || null;
  res.locals.path = req.path; res.locals.message = req.session.message || null;
  delete req.session.message; next();
});
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

function logged(req, res, next) { if (!req.session.user) return res.redirect('/login'); next(); }
function csrf(req, res, next) { if (!req.body.csrf || req.body.csrf !== req.session.csrf) return res.status(419).send('Invalid request token. Reload and try again.'); next(); }
function flash(req, msg) { req.session.message = msg; }
function log(req, action, details) { return Audit.create({ username: req.session.user, action, details: String(details).slice(0, 4000) }); }
function nav(res, active) { res.locals.active = active; }
function clean(v) { return String(v ?? '').trim(); }
function key(v) { return clean(v).toLowerCase(); }
function escapeRx(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function normHeader(s) { return clean(s).replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function rowMap(row) {
  const o = {}; for (const [k, v] of Object.entries(row)) o[normHeader(k)] = clean(v);
  const get = (...names) => { for (const n of names) { const v = o[normHeader(n)]; if (v) return v; } return ''; };
  return {
    crn: get('crn'), ern: get('ern'), student_name: get('name', 'student name', 'full name', 'name of student'),
    registration_number: get('registration number', 'registration no', 'reg no', 'reg number'),
    batch: get('batch', 'year', 'batch year'), curriculum: get('curriculum'), faculty: get('faculty'),
    department: get('department', 'dept', 'stream', 'programme', 'program'),
    academic_level: get('academic level', 'level', 'study level', 'program level'),
    gender: get('gender', 'sex'), source_sheet: get('source sheet'), source_file: get('source file')
  };
}
function dupKey(s) {
  if (s.crn) return 'crn:' + key(s.crn);
  if (s.ern) return 'ern:' + key(s.ern);
  if (s.registration_number) return 'reg:' + key(s.registration_number);
  return 'fallback:' + [s.student_name, s.batch, s.curriculum, s.faculty, s.department].map(key).join('|');
}
async function duplicateExists(s) {
  const ors = [];
  if (s.crn) ors.push({ crn: new RegExp('^' + escapeRx(s.crn) + '$', 'i') });
  if (s.ern) ors.push({ ern: new RegExp('^' + escapeRx(s.ern) + '$', 'i') });
  if (s.registration_number) ors.push({ registration_number: new RegExp('^' + escapeRx(s.registration_number) + '$', 'i') });
  if (!ors.length) return !!(await Student.exists({ student_name: s.student_name, batch: s.batch, curriculum: s.curriculum, faculty: s.faculty, department: s.department }));
  return !!(await Student.exists({ $or: ors }));
}
const FILTER_FIELDS = ['department', 'faculty', 'batch', 'curriculum', 'academic_level'];
const CHART_FIELDS = ['department', 'faculty', 'batch', 'curriculum', 'academic_level', 'gender'];
async function group(field, match = {}, limit = 60) {
  return Student.aggregate([
    { $match: match },
    { $group: { _id: { $cond: [{ $in: [{ $trim: { input: { $ifNull: ['$' + field, ''] } } }, ['', null]] }, 'Not Provided', { $trim: { input: '$' + field } }] }, value: { $sum: 1 } } },
    { $sort: { value: -1, _id: 1 } }, { $limit: limit }, { $project: { _id: 0, label: '$_id', value: 1 } }
  ]);
}
function buildMatch(filters = {}, omitField = '') {
  const match = {};
  for (const field of [...FILTER_FIELDS, 'gender']) if (field !== omitField && clean(filters[field])) match[field] = clean(filters[field]);
  return match;
}
async function dashboardData(filters = {}) {
  const match = buildMatch(filters);
  const [total, dept, faculty, curriculum, batch, academicLevel, gender, missing, latest, options] = await Promise.all([
    Student.countDocuments(match), group('department', match), group('faculty', match), group('curriculum', match),
    group('batch', match), group('academic_level', match), group('gender', match),
    Promise.all(['crn', 'ern', 'student_name', 'registration_number', 'batch', 'curriculum', 'faculty', 'department', 'academic_level', 'gender'].map(async field => ({
      label: field, value: await Student.countDocuments({ ...match, $or: [{ [field]: '' }, { [field]: null }, { [field]: { $exists: false } }] })
    }))),
    ImportBatch.findOne().sort({ createdAt: -1 }).lean(),
    Promise.all(FILTER_FIELDS.map(async field => {
      const values = await Student.distinct(field, buildMatch(filters, field));
      return [field, values.map(clean).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true } ))];
    }))
  ]);
  batch.sort((a, b) => a.label === 'Not Provided' ? 1 : b.label === 'Not Provided' ? -1 : a.label.localeCompare(b.label, undefined, { numeric: true }));
  const genderRecords = gender.filter(x => x.label !== 'Not Provided').reduce((sum, x) => sum + x.value, 0);
  const academicRecords = academicLevel.filter(x => x.label !== 'Not Provided').reduce((sum, x) => sum + x.value, 0);
  const topDept = dept.find(x => x.label !== 'Not Provided');
  const topFaculty = faculty.find(x => x.label !== 'Not Provided');
  const topBatch = batch.find(x => x.label !== 'Not Provided');
  const missingTotal = missing.reduce((sum, x) => sum + x.value, 0);
  const insights = [];
  if (topDept && total) insights.push(`${topDept.label} has the largest department group (${topDept.value.toLocaleString()} records, ${(topDept.value / total * 100).toFixed(1)}% of the current selection).`);
  if (topFaculty && total) insights.push(`${topFaculty.label} is the most represented faculty (${topFaculty.value.toLocaleString()} records).`);
  if (topBatch) insights.push(`Batch ${topBatch.label} has the highest record count (${topBatch.value.toLocaleString()}).`);
  if (genderRecords) insights.push(`Gender is populated for ${genderRecords.toLocaleString()} of ${total.toLocaleString()} selected records (${(genderRecords / Math.max(total, 1) * 100).toFixed(1)}%).`);
  else insights.push('Gender analysis is unavailable because the selected records contain no populated gender values.');
  if (academicRecords) insights.push(`Academic level is recorded for ${academicRecords.toLocaleString()} of ${total.toLocaleString()} selected records.`);
  else insights.push('Academic-level analysis is unavailable until an explicit academic-level field is imported.');
  const [departmentCount, facultyCount, batchCount] = [dept, faculty, batch].map(rows => rows.filter(x => x.label !== 'Not Provided').length);
  return {
    total, dept, faculty, curriculum, batch, academicLevel, gender, missing, latest, insights,
    genderRecords, academicRecords, departments: departmentCount, faculties: facultyCount, batches: batchCount,
    options: Object.fromEntries(options)
  };
}

app.get('/', logged, async (req, res) => { nav(res, 'home'); const d = await dashboardData(); res.render('dashboard', { d }); });
app.get('/login', (req, res) => res.render('login', { error: null }));
app.post('/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
  const u = await User.findOne({ username: clean(req.body.username) });
  if (!u || !await bcrypt.compare(req.body.password || '', u.password_hash)) return res.status(401).render('login', { error: 'Incorrect username or password.' });
  req.session.regenerate(err => { if (err) return res.status(500).send('Session error'); req.session.user = u.username; req.session.role = u.role; req.session.csrf = crypto.randomBytes(32).toString('hex'); res.redirect('/'); });
});
app.post('/logout', logged, csrf, (req, res) => req.session.destroy(() => res.redirect('/login')));
app.get('/setup', async (req, res) => { const n = await User.countDocuments(); res.render('setup', { done: n > 0, error: null }); });
app.post('/setup', csrf, async (req, res) => {
  if (await User.countDocuments()) return res.status(403).render('setup', { done: true, error: 'An administrator already exists. Setup is locked.' });
  const username = clean(req.body.username), password = req.body.password || '';
  if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(username) || password.length < 12) return res.status(400).render('setup', { done: false, error: 'Use a valid username and password of at least 12 characters.' });
  await User.create({ username, password_hash: await bcrypt.hash(password, 12) });
  res.render('setup', { done: true, error: 'Administrator created. Sign in now.' });
});

app.get('/api/dashboard', logged, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const data = await dashboardData(req.query);
  res.json(data);
});

app.get('/directory', logged, async (req, res) => {
  nav(res, 'directory');
  const page = Math.max(1, Number(req.query.page) || 1), limit = 50, q = clean(req.query.q), match = {};
  for (const field of ['department', 'faculty', 'batch', 'curriculum', 'academic_level']) if (req.query[field]) match[field] = req.query[field];
  if (q) match.$or = ['student_name', 'crn', 'ern', 'registration_number'].map(f => ({ [f]: { $regex: escapeRx(q), $options: 'i' } }));
  if (req.query.letter) match.student_name = { $regex: '^' + escapeRx(req.query.letter), $options: 'i' };
  const [data, total, deps, facs, batches] = await Promise.all([Student.find(match).sort({ student_name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(), Student.countDocuments(match), group('department'), group('faculty'), group('batch')]);
  res.render('directory', { data, total, page, pages: Math.max(1, Math.ceil(total / limit)), q, filters: req.query, deps, facs, batches });
});

app.get('/gpa-calculator', logged, (req, res) => { nav(res, 'gpa'); res.render('gpa_calculator'); });

app.get('/analytics', logged, async (req, res) => {
  nav(res, 'analytics');
  const d = await dashboardData();
  const numeric = d.batch.map(x => Number(x.label)).filter(Number.isFinite);
  let hist = [];
  if (numeric.length) {
    const min = Math.min(...numeric), max = Math.max(...numeric), step = Math.max(1, Math.ceil((max - min + 1) / 8));
    for (let start = min; start <= max; start += step) hist.push({ label: `${start}–${Math.min(max, start + step - 1)}`, value: numeric.filter(v => v >= start && v < start + step).length });
  }
  const byYear = await Student.aggregate([
    { $match: { batch: { $nin: ['', null] }, department: { $nin: ['', null] } } },
    { $group: { _id: { batch: '$batch', department: '$department' }, value: { $sum: 1 } } },
    { $sort: { '_id.batch': 1 } }, { $limit: 400 }
  ]);
  const labels = [...new Set(byYear.map(x => x._id.batch))];
  const stacked = { labels, datasets: [...new Set(byYear.map(x => x._id.department || 'Not Provided'))].map(dep => ({ label: dep, data: labels.map(y => byYear.find(x => x._id.batch === y && (x._id.department || 'Not Provided') === dep)?.value || 0) })) };
  res.render('analytics', { d, hist, stacked });
});

app.get('/manage', logged, async (req, res) => {
  nav(res, 'manage'); const q = clean(req.query.q);
  const match = q ? { $or: ['student_name', 'crn', 'ern', 'registration_number'].map(f => ({ [f]: { $regex: escapeRx(q), $options: 'i' } })) } : {};
  const [rows, total] = await Promise.all([Student.find(match).sort({ _id: -1 }).limit(300).lean(), Student.countDocuments()]);
  res.render('manage', { rows, total, q });
});
app.post('/manage', logged, csrf, async (req, res) => {
  const action = req.body.action;
  try {
    if (action === 'delete_one' || action === 'delete_selected') {
      const ids = action === 'delete_one' ? [req.body.id] : [].concat(req.body.ids || []);
      const valid = ids.filter(mongoose.isValidObjectId);
      if (!valid.length) throw Error('Select valid student records.');
      await Promise.all([Profile.deleteMany({ student_id: { $in: valid } }), Result.deleteMany({ student_id: { $in: valid } })]);
      const r = await Student.deleteMany({ _id: { $in: valid } });
      await log(req, 'Delete student records', `Deleted ${r.deletedCount} records`); flash(req, `${r.deletedCount} student record(s) deleted.`);
    } else if (action === 'flush_all') {
      if (req.body.confirm_text !== 'DELETE ALL STUDENTS') throw Error('Confirmation text did not match. No records were deleted.');
      const n = await Student.countDocuments();
      await Promise.all([Student.deleteMany({}), Profile.deleteMany({}), Result.deleteMany({})]);
      await log(req, 'FLUSH ALL STUDENT RECORDS', `Deleted ${n} students; users, import history and audit logs retained.`);
      flash(req, `All ${n} student records deleted. Administrator accounts, import history and audit logs were retained.`);
    }
  } catch (e) { flash(req, 'Operation failed: ' + e.message); }
  res.redirect('/manage');
});

app.get('/import', logged, async (req, res) => { nav(res, 'import'); const history = await ImportBatch.find().sort({ createdAt: -1 }).limit(30).lean(); res.render('import', { history, summary: null, error: null }); });
app.post('/import', logged, upload.single('csv'), csrf, async (req, res) => {
  let summary = null, error = null;
  try {
    if (!req.file) throw Error('Choose a CSV file.');
    const raw = req.file.buffer.toString('utf8'), firstLine = raw.split(/\r?\n/, 1)[0] || '';
    const candidates = [',', ';', '\t', '|'];
    const delimiter = candidates.sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
    const rows = parse(raw, { columns: true, skip_empty_lines: true, bom: true, relax_column_count: true, trim: true, delimiter });
    if (!rows.length) throw Error('No data rows found.');
    const headers = Object.keys(rows[0]), mapped = rows.map(rowMap);
    if (!mapped.some(x => x.student_name)) throw Error('Could not detect student name. Headings found: ' + headers.join(', '));
    let ok = 0, skip = 0, dups = 0; const seen = new Set();
    for (const student of mapped) {
      if (!student.student_name) { skip++; continue; }
      const k = dupKey(student);
      if (seen.has(k)) { skip++; dups++; continue; }
      seen.add(k);
      if (await duplicateExists(student)) { skip++; dups++; continue; }
      await Student.create({ ...student, source_file: req.file.originalname }); ok++;
    }
    summary = { total: rows.length, ok, skip, duplicates: dups };
    await ImportBatch.create({ filename: req.file.originalname, total_rows: rows.length, imported_rows: ok, skipped_rows: skip, duplicates: dups, imported_by: req.session.user });
    await log(req, 'CSV import', JSON.stringify(summary));
  } catch (e) { error = e.message; }
  nav(res, 'import'); const history = await ImportBatch.find().sort({ createdAt: -1 }).limit(30).lean();
  res.render('import', { history, summary, error });
});

app.get('/quality', logged, async (req, res) => {
  nav(res, 'quality'); const fields = ['crn', 'ern', 'student_name', 'registration_number', 'batch', 'curriculum', 'faculty', 'department', 'academic_level', 'gender'];
  const total = await Student.countDocuments();
  const quality = await Promise.all(fields.map(async field => {
    const missing = await Student.countDocuments({ $or: [{ [field]: '' }, { [field]: null }, { [field]: { $exists: false } }] });
    return { field, available: total - missing, missing, pct: total ? ((total - missing) / total * 100).toFixed(1) : 0 };
  }));
  const dup = await Promise.all(['crn', 'ern', 'registration_number'].map(async field => ({
    field, count: (await Student.aggregate([{ $match: { [field]: { $nin: ['', null] } } }, { $group: { _id: '$' + field, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $count: 'n' }]))[0]?.n || 0
  })));
  res.render('quality', { total, quality, dup });
});

app.get('/seed', logged, async (req, res) => {
  const n = await Student.countDocuments(); if (n) return res.status(409).send('Seed stopped: student collection is not empty.');
  const csvPath = path.join(__dirname, 'private', 'initial_students.csv'); if (!fs.existsSync(csvPath)) return res.status(404).send('Initial CSV missing.');
  const rows = parse(fs.readFileSync(csvPath, 'utf8'), { columns: true, skip_empty_lines: true, bom: true });
  const docs = rows.map(rowMap).filter(x => x.student_name).map(x => ({ ...x, source_file: 'All.xlsx' }));
  await Student.insertMany(docs, { ordered: false });
  await ImportBatch.create({ filename: 'All.xlsx', total_rows: docs.length, imported_rows: docs.length, skipped_rows: 0, imported_by: req.session.user });
  await log(req, 'Initial dataset import', `${docs.length} records from All.xlsx`);
  res.send(`Imported ${docs.length} initial records. Verify, then remove/disable the /seed route and delete private/initial_students.csv.`);
});

app.use((err, req, res, next) => {
  console.error('NCIT portal request failed:', err);
  if (res.headersSent) return next(err);
  res.status(500).send('An unexpected server error occurred. Check the Vercel Runtime Logs.');
});

// Vercel imports this Express app as a serverless function.
module.exports = app;

// Preserve the existing local Windows/Linux workflow.
if (require.main === module) {
  ensureMongoConnection().then(() => {
    console.log('Connected to MongoDB Atlas');
    const port = process.env.PORT || 3000;
    app.listen(port, () => console.log(`NCIT portal running at http://localhost:${port}`));
  }).catch(err => {
    console.error('MongoDB connection failed:', err);
    process.exit(1);
  });
}
