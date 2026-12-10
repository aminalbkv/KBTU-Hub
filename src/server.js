// UMS — сервер сайта. База данных подключается прямо из интерфейса (раздел «База данных»).
// По умолчанию работает встроенная SQLite (ums.db), для PostgreSQL нужен пакет pg (npm install).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Project root (one level above src/). The database file and settings live here, not inside src/.
const ROOT = path.join(__dirname, '..');
// Load settings from .env if it exists (copy .env.example to .env). Passwords are never stored in the code.
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch {}

const PORT = process.env.PORT || 3000;
const CFG = path.join(ROOT, 'db-config.json');

// Demo account passwords come from .env. If one is missing, a random one is generated and printed once.
function demoPw(name) {
  if (process.env[name]) return process.env[name];
  const pw = crypto.randomBytes(6).toString('hex');
  console.log(`${name} is not set in .env, generated password: ${pw}`);
  return pw;
}

// ---------- схема ----------
const schema = (k) => {
  const ID = k === 'pg' ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  return `
CREATE TABLE IF NOT EXISTS roles (id ${ID}, name VARCHAR(30) NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS users (id ${ID}, full_name VARCHAR(100) NOT NULL, email VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL, role_id INT NOT NULL REFERENCES roles(id),
  status VARCHAR(20) NOT NULL DEFAULT 'active', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS request_types (id ${ID}, name VARCHAR(50) NOT NULL, description TEXT);
CREATE TABLE IF NOT EXISTS statuses (id ${ID}, name VARCHAR(30) NOT NULL, description TEXT);
CREATE TABLE IF NOT EXISTS requests (id ${ID}, user_id INT NOT NULL REFERENCES users(id),
  request_type_id INT NOT NULL REFERENCES request_types(id), status_id INT NOT NULL REFERENCES statuses(id),
  description TEXT, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS departments (id ${ID}, name VARCHAR(100) NOT NULL, faculty VARCHAR(100));
CREATE TABLE IF NOT EXISTS courses (id ${ID}, title VARCHAR(100) NOT NULL, code VARCHAR(20) NOT NULL, credits INT NOT NULL,
  department_id INT NOT NULL REFERENCES departments(id));
CREATE TABLE IF NOT EXISTS enrollments (id ${ID}, user_id INT NOT NULL REFERENCES users(id),
  course_id INT NOT NULL REFERENCES courses(id), enrollment_date DATE NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'active');
CREATE TABLE IF NOT EXISTS course_grades (
  id ${ID}, user_id INT NOT NULL REFERENCES users(id), course_id INT NOT NULL REFERENCES courses(id),
  semester VARCHAR(30) NOT NULL DEFAULT '2026-Fall', letter_grade VARCHAR(3) NOT NULL,
  grade_points REAL NOT NULL CHECK(grade_points >= 0 AND grade_points <= 4),
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, course_id, semester));
CREATE TABLE IF NOT EXISTS attestations (
  id ${ID}, user_id INT NOT NULL REFERENCES users(id), course_id INT NOT NULL REFERENCES courses(id),
  semester VARCHAR(30) NOT NULL DEFAULT '2026-Fall', attestation_no INT NOT NULL CHECK(attestation_no IN (1,2)),
  score REAL NOT NULL CHECK(score >= 0 AND score <= 100),
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, course_id, semester, attestation_no));
CREATE TABLE IF NOT EXISTS schedule_items (id ${ID}, course_id INT NOT NULL REFERENCES courses(id),
  teacher_id INT REFERENCES users(id), day_of_week INT NOT NULL CHECK(day_of_week BETWEEN 1 AND 7),
  start_time VARCHAR(5) NOT NULL, end_time VARCHAR(5) NOT NULL, room VARCHAR(80), semester VARCHAR(30) DEFAULT '2026-Fall');
CREATE TABLE IF NOT EXISTS announcements (id ${ID}, title VARCHAR(180) NOT NULL, body TEXT NOT NULL,
  created_by INT REFERENCES users(id), created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS video_lessons (id ${ID}, course_id INT REFERENCES courses(id), title VARCHAR(180) NOT NULL,
  url TEXT NOT NULL, description TEXT, created_by INT REFERENCES users(id), created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS notifications (id ${ID}, user_id INT REFERENCES users(id), title VARCHAR(180) NOT NULL,
  body TEXT NOT NULL, is_read INT NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);`;
};
const TABLES = ['roles', 'users', 'request_types', 'statuses', 'requests', 'departments', 'courses', 'enrollments', 'course_grades', 'attestations', 'schedule_items', 'announcements', 'video_lessons', 'notifications'];

// ---------- подключения к БД ----------
function sqliteConn() {
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(path.join(ROOT, process.env.DB_FILE || 'ums.db'));
  d.exec('PRAGMA foreign_keys = ON');
  return {
    kind: 'sqlite', label: 'SQLite · файл ums.db',
    async q(sql, p = []) {
      const values = [];
      const normalized = sql.replace(/\$(\d+)/g, (_, n) => { values.push(p[Number(n) - 1]); return '?'; });
      const s = d.prepare(normalized);
      return /^\s*select|returning/i.test(sql) ? s.all(...values) : (s.run(...values), []);
    },
    async exec(sql) { d.exec(sql); },
    async close() {},
  };
}
function pgConn(c) {
  let Pool;
  try { Pool = require('pg').Pool; } catch { throw new Error('Не установлен пакет pg. Выполните в папке проекта: npm install'); }
  const pool = new Pool({ host: c.host, port: Number(c.port) || 5432, database: c.database, user: c.user, password: c.password, connectionTimeoutMillis: 5000, max: 5 });
  return {
    kind: 'pg', label: `PostgreSQL · ${c.database} @ ${c.host}:${c.port || 5432}`,
    async q(sql, p = []) { return (await pool.query(sql, p)).rows; },
    async exec(sql) { await pool.query(sql); },
    async close() { await pool.end(); },
  };
}

// ---------- пароли ----------
const hash = (pw) => { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(pw, s, 32).toString('hex'); };
function verifyScrypt(pw, stored) {
  const [s, h] = stored.split(':');
  const a = Buffer.from(crypto.scryptSync(pw, s, 32).toString('hex'));
  const b = Buffer.from(h);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
async function checkPw(pw, u) {
  if (u.password_hash.includes(':')) return verifyScrypt(pw, u.password_hash);
  // хеш bcrypt из скрипта pgAdmin (pgcrypto) проверяем средствами PostgreSQL
  if (u.password_hash.startsWith('$2') && conn.kind === 'pg') {
    const r = await conn.q('SELECT (password_hash = crypt($1, password_hash)) AS ok FROM users WHERE id = $2', [pw, u.id]);
    return !!(r[0] && r[0].ok);
  }
  return false;
}

// ---------- первоначальное заполнение ----------
// Добавляет профиль преподавателя: роль, колонку courses.teacher_id и демо-преподавателя.
// Безопасно выполняется повторно и на уже существующих базах.
async function migrate(c) {
  try { await c.exec(`ALTER TABLE courses ADD COLUMN ${c.kind === 'pg' ? 'IF NOT EXISTS ' : ''}teacher_id INT REFERENCES users(id)`); } catch {}
  await c.q("INSERT INTO roles(name) SELECT 'teacher' WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'teacher')");
  const t = await c.q("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'teacher'");
  if (!t.length) {
    try {
      const r = await c.q("INSERT INTO users(full_name,email,password_hash,role_id) VALUES ($1,$2,$3,(SELECT id FROM roles WHERE name = 'teacher')) RETURNING id", ['Айгерим Сериккызы', 'teacher@ums.kz', hash(demoPw('DEMO_TEACHER_PASSWORD'))]);
      await c.q('UPDATE courses SET teacher_id = $1 WHERE teacher_id IS NULL', [r[0].id]);
    } catch {}
  }
}
async function ensureSchema(c) {
  await c.exec(schema(c.kind));
  const n = Number((await c.q('SELECT COUNT(*) AS c FROM roles'))[0].c);
  if (n === 0) await seedBase(c);
  await migrate(c);
}
async function seedBase(c) {
  const q = (s, p) => c.q(s, p);
  await q("INSERT INTO roles(name) VALUES ('student')"); await q("INSERT INTO roles(name) VALUES ('admin')");
  for (const [n1, d] of [['Pending', 'Ожидает рассмотрения'], ['In Review', 'На проверке'], ['Approved', 'Одобрено'], ['Rejected', 'Отклонено']]) await q('INSERT INTO statuses(name,description) VALUES ($1,$2)', [n1, d]);
  for (const [n1, d] of [['Transcript Request', 'Справка об оценках'], ['Course Change', 'Смена курса'], ['Dormitory Request', 'Заявка на общежитие'], ['Certificate Request', 'Запрос справки'], ['Other Request', 'Другое']]) await q('INSERT INTO request_types(name,description) VALUES ($1,$2)', [n1, d]);
  await q("INSERT INTO departments(name,faculty) VALUES ('Информатика','Факультет ИТ')"); await q("INSERT INTO departments(name,faculty) VALUES ('Экономика','Бизнес-школа')");
  for (const [t, c1, cr, dep] of [['Базы данных', 'CS201', 5, 1], ['Веб-разработка', 'CS230', 4, 1], ['Микроэкономика', 'EC101', 3, 2]]) await q('INSERT INTO courses(title,code,credits,department_id) VALUES ($1,$2,$3,$4)', [t, c1, cr, dep]);
  await q('INSERT INTO users(full_name,email,password_hash,role_id) VALUES ($1,$2,$3,1)', ['Нурлима Ахметова', 'nurlima@ums.kz', hash(demoPw('DEMO_STUDENT_PASSWORD'))]);
  await q('INSERT INTO users(full_name,email,password_hash,role_id) VALUES ($1,$2,$3,2)', ['Администратор', 'admin@ums.kz', hash(demoPw('DEMO_ADMIN_PASSWORD'))]);
  for (const cid of [1, 2, 3]) await q("INSERT INTO enrollments(user_id,course_id,enrollment_date) VALUES (1,$1,'2026-09-01')", [cid]);
  for (const [t, s, d, dt] of [[1, 3, 'Для визы', '2026-10-28'], [2, 2, 'Перейти на CS230', '2026-10-25'], [3, 1, 'Нужно место в общежитии', '2026-10-20']])
    await q('INSERT INTO requests(user_id,request_type_id,status_id,description,created_at) VALUES (1,$1,$2,$3,$4)', [t, s, d, dt]);
}

let conn;
const sessions = new Map();

// ---------- запросы ----------
const REQ = `SELECT r.id, r.description, r.created_at, r.updated_at, u.full_name AS user_name,
  t.name AS type, t.description AS type_ru, s.name AS status
  FROM requests r JOIN users u ON u.id = r.user_id JOIN request_types t ON t.id = r.request_type_id
  JOIN statuses s ON s.id = r.status_id`;

function send(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
const readBody = (req) => new Promise((ok) => {
  let s = ''; req.on('data', (c) => { s += c; if (s.length > 1e6) req.destroy(); });
  req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch { ok({}); } });
});

async function dbStatus() {
  const tables = [];
  for (const t of TABLES) {
    try { tables.push({ name: t, count: Number((await conn.q(`SELECT COUNT(*) AS c FROM ${t}`))[0].c) }); }
    catch { tables.push({ name: t, count: null }); }
  }
  return { kind: conn.kind, label: conn.label, tables };
}

async function api(req, res, p) {
  const b = ['POST', 'PATCH'].includes(req.method) ? await readBody(req) : {};

  if (p === '/api/login' && req.method === 'POST') {
    const r = await conn.q('SELECT u.id, u.full_name, u.email, u.password_hash, u.status, ro.name AS role FROM users u JOIN roles ro ON ro.id = u.role_id WHERE u.email = $1', [String(b.email || '').trim().toLowerCase()]);
    const u = r[0];
    if (!u || u.status === 'blocked' || !(await checkPw(String(b.password || ''), u))) return send(res, 401, { error: 'Неверный email или пароль' });
    const token = crypto.randomBytes(24).toString('hex');
    const user = { id: u.id, full_name: u.full_name, email: u.email, role: u.role };
    sessions.set(token, user);
    return send(res, 200, { token, user });
  }
  if (p === '/api/register' && req.method === 'POST') {
    if (!b.full_name || !b.email || !b.password || String(b.password).length < 6) return send(res, 400, { error: 'Заполните все поля (пароль от 6 символов)' });
    try {
      await conn.q("INSERT INTO users(full_name,email,password_hash,role_id) VALUES ($1,$2,$3,(SELECT id FROM roles WHERE name = 'student'))", [String(b.full_name).slice(0, 100), String(b.email).trim().toLowerCase(), hash(String(b.password))]);
    } catch { return send(res, 409, { error: 'Такой email уже зарегистрирован' }); }
    return send(res, 201, { ok: true });
  }

  const user = sessions.get((req.headers.authorization || '').replace('Bearer ', ''));
  if (!user) return send(res, 401, { error: 'Требуется вход' });
  const admin = user.role === 'admin';
  const needAdmin = () => { send(res, 403, { error: 'Только для администратора' }); };

  if (p === '/api/request-types') return send(res, 200, await conn.q('SELECT * FROM request_types ORDER BY id'));
  if (p === '/api/requests' && req.method === 'GET') {
    return send(res, 200, admin
      ? await conn.q(REQ + ' ORDER BY r.created_at DESC, r.id DESC')
      : await conn.q(REQ + ' WHERE r.user_id = $1 ORDER BY r.created_at DESC, r.id DESC', [user.id]));
  }
  if (p === '/api/requests' && req.method === 'POST') {
    const t = Number(b.request_type_id);
    if (!(await conn.q('SELECT 1 AS x FROM request_types WHERE id = $1', [t])).length) return send(res, 400, { error: 'Неизвестный тип заявки' });
    const r = await conn.q("INSERT INTO requests(user_id,request_type_id,status_id,description) VALUES ($1,$2,(SELECT id FROM statuses WHERE name = 'Pending'),$3) RETURNING id", [user.id, t, String(b.description || '').slice(0, 1000)]);
    return send(res, 201, { id: r[0].id });
  }
  const m = p.match(/^\/api\/requests\/(\d+)\/status$/);
  if (m && req.method === 'PATCH') {
    if (!admin) return needAdmin();
    const s = await conn.q('SELECT id FROM statuses WHERE name = $1', [String(b.status || '')]);
    if (!s.length) return send(res, 400, { error: 'Неизвестный статус' });
    await conn.q('UPDATE requests SET status_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [s[0].id, Number(m[1])]);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/stats') {
    if (!admin) return needAdmin();
    const rows = await conn.q('SELECT s.name, COUNT(r.id) AS c FROM statuses s LEFT JOIN requests r ON r.status_id = s.id GROUP BY s.name');
    const by = {}; let total = 0;
    rows.forEach((r) => { by[r.name] = Number(r.c); total += Number(r.c); });
    return send(res, 200, { total, by });
  }
  if (p === '/api/users' && req.method === 'GET') {
    if (!admin) return needAdmin();
    return send(res, 200, await conn.q('SELECT u.id, u.full_name, u.email, u.status, ro.name AS role, u.created_at FROM users u JOIN roles ro ON ro.id = u.role_id ORDER BY u.id'));
  }
  if (p === '/api/my-courses') {
    return send(res, 200, await conn.q('SELECT c.title, c.code, c.credits, d.name AS department FROM enrollments e JOIN courses c ON c.id = e.course_id JOIN departments d ON d.id = c.department_id WHERE e.user_id = $1', [user.id]));
  }

  // ----- GPA и аттестации -----
  if (p === '/api/academic/summary' && req.method === 'GET') {
    if (user.role !== 'student') return send(res, 403, { error: 'Раздел доступен студентам' });
    const rows = await conn.q(`SELECT c.id AS course_id, c.title, c.code, c.credits,
      g.letter_grade, g.grade_points, g.semester,
      a1.score AS attestation1, a2.score AS attestation2
      FROM enrollments e JOIN courses c ON c.id = e.course_id
      LEFT JOIN course_grades g ON g.user_id=e.user_id AND g.course_id=c.id
      LEFT JOIN attestations a1 ON a1.user_id=e.user_id AND a1.course_id=c.id AND a1.attestation_no=1 AND a1.semester=COALESCE(g.semester,'2026-Fall')
      LEFT JOIN attestations a2 ON a2.user_id=e.user_id AND a2.course_id=c.id AND a2.attestation_no=2 AND a2.semester=COALESCE(g.semester,'2026-Fall')
      WHERE e.user_id=$1 ORDER BY c.title`, [user.id]);
    const graded = rows.filter(x => x.grade_points !== null && x.grade_points !== undefined);
    const credits = graded.reduce((n,x) => n + Number(x.credits), 0);
    const weighted = graded.reduce((n,x) => n + Number(x.credits)*Number(x.grade_points), 0);
    return send(res, 200, { gpa: credits ? Number((weighted/credits).toFixed(2)) : null,
      graded_credits: credits, courses: rows });
  }
  if (p === '/api/academic/grades' && req.method === 'POST') {
    if (!['admin','teacher'].includes(user.role)) return send(res, 403, { error: 'Недостаточно прав' });
    const studentId=Number(b.user_id), courseId=Number(b.course_id);
    const semester=String(b.semester || '2026-Fall').slice(0,30);
    const letter=String(b.letter_grade || '').toUpperCase();
    const scale={'A':4.0,'A-':3.67,'B+':3.33,'B':3.0,'B-':2.67,'C+':2.33,'C':2.0,'C-':1.67,'D+':1.33,'D':1.0,'F':0.0};
    if (!Number.isInteger(studentId)||!Number.isInteger(courseId)||!(letter in scale)) return send(res,400,{error:'Выберите студента, курс и буквенную оценку'});
    const course=await conn.q('SELECT teacher_id FROM courses WHERE id=$1',[courseId]);
    if (!course.length) return send(res,404,{error:'Курс не найден'});
    if (user.role==='teacher' && Number(course[0].teacher_id)!==Number(user.id)) return send(res,403,{error:'Можно выставлять оценки только по своим курсам'});
    const enrolled=await conn.q('SELECT 1 AS x FROM enrollments WHERE user_id=$1 AND course_id=$2',[studentId,courseId]);
    if (!enrolled.length) return send(res,400,{error:'Студент не записан на этот курс'});
    const scores=[['1',b.attestation1],['2',b.attestation2]];
    for (const [no,raw] of scores) {
      if (raw!=='' && raw!==null && raw!==undefined) {
        const score=Number(raw);
        if (!Number.isFinite(score)||score<0||score>100) return send(res,400,{error:'Баллы аттестации должны быть от 0 до 100'});
        await conn.q(`INSERT INTO attestations(user_id,course_id,semester,attestation_no,score)
          VALUES ($1,$2,$3,$4,$5) ON CONFLICT(user_id,course_id,semester,attestation_no)
          DO UPDATE SET score=EXCLUDED.score,updated_at=CURRENT_TIMESTAMP`,[studentId,courseId,semester,Number(no),score]);
      }
    }
    await conn.q(`INSERT INTO course_grades(user_id,course_id,semester,letter_grade,grade_points)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT(user_id,course_id,semester)
      DO UPDATE SET letter_grade=EXCLUDED.letter_grade,grade_points=EXCLUDED.grade_points,updated_at=CURRENT_TIMESTAMP`,
      [studentId,courseId,semester,letter,scale[letter]]);
    return send(res,200,{ok:true,grade_points:scale[letter]});
  }

  // ----- преподаватели и курсы -----
  if (p === '/api/teacher/courses') {
    if (user.role !== 'teacher') return send(res, 403, { error: 'Только для преподавателя' });
    const rows = await conn.q('SELECT c.id, c.title, c.code, c.credits, d.name AS department, (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS students FROM courses c JOIN departments d ON d.id = c.department_id WHERE c.teacher_id = $1 ORDER BY c.id', [user.id]);
    return send(res, 200, rows.map((r) => ({ ...r, students: Number(r.students) })));
  }
  const mc = p.match(/^\/api\/courses\/(\d+)\/students$/);
  if (mc) {
    const c = await conn.q('SELECT teacher_id FROM courses WHERE id = $1', [Number(mc[1])]);
    if (!c.length) return send(res, 404, { error: 'Курс не найден' });
    if (!admin && c[0].teacher_id !== user.id) return send(res, 403, { error: 'Это не ваш курс' });
    return send(res, 200, await conn.q('SELECT u.id, u.full_name, u.email, e.status, e.enrollment_date FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.course_id = $1 ORDER BY u.full_name', [Number(mc[1])]));
  }
  if (p === '/api/courses' && req.method === 'GET') {
    if (!admin) return needAdmin();
    const rows = await conn.q('SELECT c.id, c.title, c.code, c.credits, c.teacher_id, d.name AS department, (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS students FROM courses c JOIN departments d ON d.id = c.department_id ORDER BY c.id');
    return send(res, 200, rows.map((r) => ({ ...r, students: Number(r.students) })));
  }
  const mt = p.match(/^\/api\/courses\/(\d+)\/teacher$/);
  if (mt && req.method === 'PATCH') {
    if (!admin) return needAdmin();
    let tid = null;
    if (b.teacher_id) {
      tid = Number(b.teacher_id);
      if (!(await conn.q("SELECT 1 AS x FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1 AND r.name = 'teacher'", [tid])).length) return send(res, 400, { error: 'Это не преподаватель' });
    }
    await conn.q('UPDATE courses SET teacher_id = $1 WHERE id = $2', [tid, Number(mt[1])]);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/users' && req.method === 'POST') {
    if (!admin) return needAdmin();
    if (!b.full_name || !b.email || !b.password || String(b.password).length < 6 || !['student', 'teacher'].includes(b.role)) return send(res, 400, { error: 'Заполните все поля (пароль от 6 символов, роль: студент или преподаватель)' });
    try {
      await conn.q('INSERT INTO users(full_name,email,password_hash,role_id) VALUES ($1,$2,$3,(SELECT id FROM roles WHERE name = $4))', [String(b.full_name).slice(0, 100), String(b.email).trim().toLowerCase(), hash(String(b.password)), b.role]);
    } catch { return send(res, 409, { error: 'Такой email уже зарегистрирован' }); }
    return send(res, 201, { ok: true });
  }

  // ----- Поиск по студентам, преподавателям и курсам -----
  if (p === '/api/search' && req.method === 'GET') {
    const q = String(new URL(req.url, 'http://x').searchParams.get('q') || '').trim().slice(0, 80);
    if (!q) return send(res, 200, { students: [], teachers: [], courses: [] });
    const like = `%${q}%`;
    const students = await conn.q("SELECT u.id,u.full_name,u.email FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='student' AND (u.full_name LIKE $1 OR u.email LIKE $1) ORDER BY u.full_name LIMIT 30", [like]);
    const teachers = await conn.q("SELECT u.id,u.full_name,u.email FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='teacher' AND (u.full_name LIKE $1 OR u.email LIKE $1) ORDER BY u.full_name LIMIT 30", [like]);
    const courses = await conn.q('SELECT id,title,code,credits FROM courses WHERE title LIKE $1 OR code LIKE $1 ORDER BY title LIMIT 30', [like]);
    return send(res, 200, { students, teachers, courses });
  }
  // ----- Расписание -----
  if (p === '/api/schedule' && req.method === 'GET') {
    const rows = await conn.q(`SELECT s.id,s.day_of_week,s.start_time,s.end_time,s.room,s.semester,c.id course_id,c.title,c.code,
      t.full_name teacher_name FROM schedule_items s JOIN courses c ON c.id=s.course_id LEFT JOIN users t ON t.id=s.teacher_id
      WHERE ($1='admin' OR EXISTS(SELECT 1 FROM enrollments e WHERE e.course_id=c.id AND e.user_id=$2) OR s.teacher_id=$2)
      ORDER BY s.day_of_week,s.start_time`, [user.role,user.id]);
    return send(res,200,rows);
  }
  if (p === '/api/schedule' && req.method === 'POST') {
    if (!admin) return needAdmin();
    const cid=Number(b.course_id), day=Number(b.day_of_week), st=String(b.start_time||''), en=String(b.end_time||'');
    if (!Number.isInteger(cid)||day<1||day>7||!/^([01]\d|2[0-3]):[0-5]\d$/.test(st)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(en)||st>=en) return send(res,400,{error:'Проверьте курс, день и время'});
    const c=await conn.q('SELECT teacher_id FROM courses WHERE id=$1',[cid]); if(!c.length)return send(res,404,{error:'Курс не найден'});
    await conn.q('INSERT INTO schedule_items(course_id,teacher_id,day_of_week,start_time,end_time,room,semester) VALUES($1,$2,$3,$4,$5,$6,$7)',[cid,c[0].teacher_id,day,st,en,String(b.room||'').slice(0,80),String(b.semester||'2026-Fall').slice(0,30)]);
    return send(res,201,{ok:true});
  }
  const ms=p.match(/^\/api\/schedule\/(\d+)$/);
  if(ms && req.method==='DELETE'){ if(!admin)return needAdmin(); await conn.q('DELETE FROM schedule_items WHERE id=$1',[Number(ms[1])]); return send(res,200,{ok:true}); }
  // ----- Объявления -----
  if (p === '/api/announcements' && req.method === 'GET') return send(res,200,await conn.q('SELECT a.id,a.title,a.body,a.created_at,u.full_name author FROM announcements a LEFT JOIN users u ON u.id=a.created_by ORDER BY a.created_at DESC LIMIT 100'));
  if (p === '/api/announcements' && req.method === 'POST') { if(!admin)return needAdmin(); if(!b.title||!b.body)return send(res,400,{error:'Введите заголовок и текст'}); await conn.q('INSERT INTO announcements(title,body,created_by) VALUES($1,$2,$3)',[String(b.title).slice(0,180),String(b.body).slice(0,5000),user.id]); await conn.q('INSERT INTO notifications(user_id,title,body) SELECT id,$1,$2 FROM users WHERE id<>$3',[String(b.title).slice(0,180),String(b.body).slice(0,500),user.id]); return send(res,201,{ok:true}); }
  // ----- Видеоуроки -----
  if (p === '/api/videos' && req.method === 'GET') return send(res,200,await conn.q(`SELECT v.id,v.title,v.url,v.description,c.title course_title FROM video_lessons v LEFT JOIN courses c ON c.id=v.course_id ORDER BY v.created_at DESC`));
  if (p === '/api/videos' && req.method === 'POST') { if(!admin && user.role!=='teacher')return send(res,403,{error:'Недостаточно прав'}); if(!b.title||!/^https?:\/\//i.test(String(b.url||'')))return send(res,400,{error:'Введите название и корректную ссылку http/https'}); const cid=b.course_id?Number(b.course_id):null; if(user.role==='teacher'&&cid){const own=await conn.q('SELECT 1 x FROM courses WHERE id=$1 AND teacher_id=$2',[cid,user.id]);if(!own.length)return send(res,403,{error:'Можно добавлять уроки только к своим курсам'});} await conn.q('INSERT INTO video_lessons(course_id,title,url,description,created_by) VALUES($1,$2,$3,$4,$5)',[cid,String(b.title).slice(0,180),String(b.url).slice(0,1000),String(b.description||'').slice(0,1000),user.id]); return send(res,201,{ok:true}); }
  const mv=p.match(/^\/api\/videos\/(\d+)$/); if(mv&&req.method==='DELETE'){if(!admin)return needAdmin();await conn.q('DELETE FROM video_lessons WHERE id=$1',[Number(mv[1])]);return send(res,200,{ok:true});}
  // ----- Уведомления -----
  if (p === '/api/notifications' && req.method === 'GET') return send(res,200,await conn.q('SELECT id,title,body,is_read,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100',[user.id]));
  const mn=p.match(/^\/api\/notifications\/(\d+)\/read$/); if(mn&&req.method==='PATCH'){await conn.q('UPDATE notifications SET is_read=1 WHERE id=$1 AND user_id=$2',[Number(mn[1]),user.id]);return send(res,200,{ok:true});}
  // ----- CRUD пользователей -----
  const mu=p.match(/^\/api\/users\/(\d+)$/);
  if(mu&&req.method==='PATCH'){if(!admin)return needAdmin();const id=Number(mu[1]);if(id===user.id)return send(res,400,{error:'Нельзя изменить собственную запись администратора здесь'});if(b.full_name)await conn.q('UPDATE users SET full_name=$1 WHERE id=$2',[String(b.full_name).slice(0,100),id]);if(b.status && ['active','blocked'].includes(b.status))await conn.q('UPDATE users SET status=$1 WHERE id=$2',[b.status,id]);if(b.role && ['student','teacher','admin'].includes(b.role))await conn.q('UPDATE users SET role_id=(SELECT id FROM roles WHERE name=$1) WHERE id=$2',[b.role,id]);return send(res,200,{ok:true});}
  if(mu&&req.method==='DELETE'){if(!admin)return needAdmin();if(Number(mu[1])===user.id)return send(res,400,{error:'Нельзя удалить текущего администратора'});await conn.q("UPDATE users SET status='blocked' WHERE id=$1",[Number(mu[1])]);return send(res,200,{ok:true,soft_delete:true});}
  // ----- CRUD курсов -----
  if(p==='/api/courses'&&req.method==='POST'){if(!admin)return needAdmin();if(!b.title||!b.code||!Number(b.credits)||!Number(b.department_id))return send(res,400,{error:'Заполните название, код, кредиты и кафедру'});await conn.q('INSERT INTO courses(title,code,credits,department_id) VALUES($1,$2,$3,$4)',[String(b.title).slice(0,100),String(b.code).slice(0,20),Number(b.credits),Number(b.department_id)]);return send(res,201,{ok:true});}
  const mcourse=p.match(/^\/api\/courses\/(\d+)$/);if(mcourse&&req.method==='PATCH'){if(!admin)return needAdmin();await conn.q('UPDATE courses SET title=$1,code=$2,credits=$3 WHERE id=$4',[String(b.title||'').slice(0,100),String(b.code||'').slice(0,20),Number(b.credits),Number(mcourse[1])]);return send(res,200,{ok:true});}
  if(mcourse&&req.method==='DELETE'){if(!admin)return needAdmin();const id=Number(mcourse[1]);const used=await conn.q('SELECT 1 x FROM enrollments WHERE course_id=$1 UNION SELECT 1 x FROM course_grades WHERE course_id=$1',[id]);if(used.length)return send(res,409,{error:'Нельзя удалить курс с записями студентов или оценками'});await conn.q('DELETE FROM schedule_items WHERE course_id=$1',[id]);await conn.q('DELETE FROM video_lessons WHERE course_id=$1',[id]);await conn.q('DELETE FROM courses WHERE id=$1',[id]);return send(res,200,{ok:true});}

  // ----- подключение базы данных -----
  if (p === '/api/db/status') { if (!admin) return needAdmin(); return send(res, 200, await dbStatus()); }
  if (p === '/api/db/connect' && req.method === 'POST') {
    if (!admin) return needAdmin();
    let nc;
    try {
      if (b.kind === 'sqlite') { nc = sqliteConn(); await ensureSchema(nc); }
      else {
        if (!b.host || !b.database || !b.user) return send(res, 400, { error: 'Укажите хост, имя базы и пользователя' });
        nc = pgConn(b);
        await nc.q('SELECT 1 AS ok');
        if (b.create) await ensureSchema(nc);
        else {
          try { await nc.q('SELECT COUNT(*) AS c FROM users'); }
          catch { await nc.close(); return send(res, 400, { error: 'В этой базе нет таблиц UMS. Отметьте «Создать таблицы» или выполните скрипт ums_postgres.sql в pgAdmin.' }); }
        }
      }
    } catch (e) { return send(res, 400, { error: 'Не удалось подключиться: ' + e.message }); }
    const old = conn; conn = nc; sessions.clear();
    old.close().catch(() => {});
    if (nc.kind === 'pg') fs.writeFileSync(CFG, JSON.stringify({ host: b.host, port: b.port, database: b.database, user: b.user, password: b.password }));
    else fs.rmSync(CFG, { force: true });
    return send(res, 200, { ok: true, label: nc.label });
  }
  send(res, 404, { error: 'Не найдено' });
}

const server = http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  try {
    if (p.startsWith('/api/')) return await api(req, res, p);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
  } catch (e) { console.error(e); send(res, 500, { error: 'Ошибка сервера: ' + e.message }); }
});

(async () => {
  conn = null;
  if (fs.existsSync(CFG)) {
    try { conn = pgConn(JSON.parse(fs.readFileSync(CFG, 'utf8'))); await conn.q('SELECT 1 AS ok'); }
    catch (e) { console.log('Не удалось подключить сохранённую PostgreSQL:', e.message, '→ используется SQLite'); conn = null; }
  }
  if (!conn) { conn = sqliteConn(); await ensureSchema(conn); }
  server.listen(PORT, () => console.log(`UMS: http://localhost:${PORT}   (база: ${conn.label})`));
})();
