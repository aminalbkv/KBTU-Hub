// Тесты с 20 студентами. Запуск: node test-students.js
// Сервер стартует во ВРЕМЕННОЙ папке со своей чистой базой — ваша ums.db не затрагивается.
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const PORT = 3101, B = `http://localhost:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ums-'));
fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
fs.copyFileSync(path.join(__dirname, '..', 'src', 'server.js'), path.join(tmp, 'src', 'server.js'));
fs.cpSync(path.join(__dirname, '..', 'src', 'public'), path.join(tmp, 'src', 'public'), { recursive: true });
// Test-only demo passwords (not real passwords, used only inside the temporary test database)
const TEST_PW = { DEMO_STUDENT_PASSWORD: 'test-student-pw', DEMO_ADMIN_PASSWORD: 'test-admin-pw', DEMO_TEACHER_PASSWORD: 'test-teacher-pw' };
let srv;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function start() {
  srv = spawn('node', ['--no-warnings', 'src/server.js'], { cwd: tmp, env: { ...process.env, PORT, ...TEST_PW }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/'); return; } catch { await sleep(150); } }
  throw new Error('сервер не запустился');
}
const stop = () => new Promise((r) => { srv.once('exit', r); srv.kill(); });
async function call(p, { method = 'GET', body, token } = {}) {
  const res = await fetch(B + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
const login = (e, p) => call('/api/login', { method: 'POST', body: { email: e, password: p } });
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: ожидалось ${b}, получено ${a}`); };
const N = 20, results = [];
const students = Array.from({ length: N }, (_, i) => ({ n: i + 1, name: `Студент ${String(i + 1).padStart(2, '0')}`, email: `student${String(i + 1).padStart(2, '0')}@ums.kz`, pw: `pass${1000 + i}` }));
async function test(name, fn) { try { results.push({ name, ok: true, note: (await fn()) || '' }); } catch (e) { results.push({ name, ok: false, note: e.message }); } }

(async () => {
  await start();
  let A, ids = {};
  A = (await login('admin@ums.kz', TEST_PW.DEMO_ADMIN_PASSWORD)).json.token;
  await test('Регистрация 20 студентов', async () => {
    const r = await Promise.all(students.map((s) => call('/api/register', { method: 'POST', body: { full_name: s.name, email: s.email, password: s.pw } })));
    r.forEach((x, i) => eq(x.status, 201, 'студент ' + (i + 1))); return '20 × HTTP 201';
  });
  await test('Все 20 студентов входят одновременно (роль student, токены разные)', async () => {
    const t0 = Date.now();
    const r = await Promise.all(students.map((s) => login(s.email, s.pw)));
    r.forEach((x, i) => { eq(x.status, 200, 'вход ' + (i + 1)); eq(x.json.user.role, 'student', 'роль'); students[i].token = x.json.token; ids[i] = x.json.user.id; });
    eq(new Set(students.map((s) => s.token)).size, N, 'уникальных токенов'); return `20 входов за ${Date.now() - t0} мс`;
  });
  await test('Все 20 сессий активны одновременно', async () => {
    const r = await Promise.all(students.map((s) => call('/api/requests', { token: s.token }))); r.forEach((x) => eq(x.status, 200, 'статус')); return '20 × HTTP 200';
  });
  await test('У новых студентов изначально нет заявок', async () => {
    const r = await Promise.all(students.map((s) => call('/api/requests', { token: s.token }))); r.forEach((x, i) => eq(x.json.length, 0, 'заявок у ' + (i + 1))); return 'у каждого 0 заявок';
  });
  await test('Каждый студент создаёт заявку', async () => {
    const r = await Promise.all(students.map((s, i) => call('/api/requests', { method: 'POST', token: s.token, body: { request_type_id: (i % 5) + 1, description: 'Заявка ' + s.name } })));
    r.forEach((x, i) => { eq(x.status, 201, 'студент ' + (i + 1)); students[i].reqId = x.json.id; }); return '20 × HTTP 201';
  });
  await test('Каждый студент видит ровно одну свою заявку', async () => {
    for (const s of students) { const r = await call('/api/requests', { token: s.token }); eq(r.json.length, 1, s.name + ': заявок'); eq(r.json[0].id, s.reqId, s.name + ': id'); } return 'у каждого 1 заявка с верным id';
  });
  await test('Студенты не видят заявки друг друга', async () => {
    for (const s of students) { const r = await call('/api/requests', { token: s.token }); if (r.json.some((x) => x.user_name !== s.name)) throw new Error('чужая заявка у ' + s.name); } return 'чужих заявок нет ни у кого';
  });
  await test('Админ видит все заявки (3 тестовые + 20 новых)', async () => { eq((await call('/api/requests', { token: A })).json.length, 23, 'всего'); return '23 заявки'; });
  await test('Список пользователей: 23 (админ, преподаватель, тестовый студент + 20 студентов)', async () => {
    const u = (await call('/api/users', { token: A })).json; eq(u.length, 23, 'всего'); eq(u.filter((x) => x.role === 'student').length, 21, 'студентов'); return '23 пользователя, из них 21 студент'; 
  });
  await test('Статистика до обработки: всего 23, Pending 21', async () => {
    const s = (await call('/api/stats', { token: A })).json; eq(s.total, 23, 'total'); eq(s.by['Pending'], 21, 'Pending'); return 'total 23, Pending 21';
  });
  await test('Админ обрабатывает заявки: 10 одобрено, 5 отклонено, 5 без изменений', async () => {
    for (const s of students) {
      const st = s.n <= 10 ? 'Approved' : s.n <= 15 ? 'Rejected' : null; if (!st) continue;
      eq((await call(`/api/requests/${s.reqId}/status`, { method: 'PATCH', token: A, body: { status: st } })).status, 200, 'смена у ' + s.n);
    } return '15 изменений статуса';
  });
  await test('Статистика после обработки: Approved 11, Rejected 5, Pending 6', async () => {
    const s = (await call('/api/stats', { token: A })).json; eq(s.total, 23, 'total'); eq(s.by['Approved'], 11, 'Approved'); eq(s.by['Rejected'], 5, 'Rejected'); eq(s.by['Pending'], 6, 'Pending'); return 'Approved 11, Rejected 5, In Review 1, Pending 6';
  });
  await test('Каждый студент видит свой новый статус', async () => {
    for (const s of students) { const r = (await call('/api/requests', { token: s.token })).json[0]; const exp = s.n <= 10 ? 'Approved' : s.n <= 15 ? 'Rejected' : 'Pending'; eq(r.status, exp, s.name); } return 'все 20 статусов верны';
  });
  await test('Студент не может менять чужую заявку', async () => {
    const r = await Promise.all(students.map((s, i) => call(`/api/requests/${students[(i + 1) % N].reqId}/status`, { method: 'PATCH', token: s.token, body: { status: 'Approved' } }))); r.forEach((x) => eq(x.status, 403, 'статус')); return '20 × HTTP 403';
  });
  await test('Студенты не видят список пользователей', async () => {
    const r = await Promise.all(students.map((s) => call('/api/users', { token: s.token }))); r.forEach((x) => eq(x.status, 403, 'статус')); return '20 × HTTP 403';
  });
  await test('Студенты не имеют доступа к настройкам базы данных', async () => {
    const r = await Promise.all(students.map((s) => call('/api/db/status', { token: s.token }))); r.forEach((x) => eq(x.status, 403, 'статус')); return '20 × HTTP 403';
  });
  await test('Повторная регистрация существующего email отклоняется', async () => {
    eq((await call('/api/register', { method: 'POST', body: { full_name: 'Копия', email: students[0].email, password: 'abcdef' } })).status, 409, 'статус'); return 'HTTP 409';
  });
  await test('Email и id всех пользователей уникальны', async () => {
    const u = (await call('/api/users', { token: A })).json; eq(new Set(u.map((x) => x.email)).size, u.length, 'email'); eq(new Set(u.map((x) => x.id)).size, u.length, 'id'); return '23 уникальные записи';
  });
  await test('Новые студенты не записаны на курсы (пустой список без ошибки)', async () => {
    const r = await Promise.all(students.map((s) => call('/api/my-courses', { token: s.token }))); r.forEach((x) => { eq(x.status, 200, 'статус'); eq(x.json.length, 0, 'курсов'); }); return '20 × пустой список';
  });
  await test('После перезапуска: данные на месте, старые сессии сброшены', async () => {
    const old = students[0].token; await stop(); await start();
    eq((await call('/api/requests', { token: old })).status, 401, 'старый токен');
    const r = await Promise.all(students.map((s) => login(s.email, s.pw))); r.forEach((x) => eq(x.status, 200, 'вход'));
    for (let i = 0; i < N; i++) { const l = await call('/api/requests', { token: r[i].json.token }); eq(l.json.length, 1, 'заявок у ' + (i + 1)); }
    return '20 входов успешны, 20 заявок сохранены';
  });
  await stop(); fs.rmSync(tmp, { recursive: true, force: true });
  results.forEach((r, i) => console.log(`${String(i + 1).padStart(2)}. [${r.ok ? 'PASS' : 'FAIL'}] ${r.name} — ${r.note}`));
  const p = results.filter((r) => r.ok).length; console.log(`\nИтого: ${p}/${results.length} пройдено`);
  fs.writeFileSync('test-students-results.json', JSON.stringify(results, null, 2)); process.exit(p === results.length ? 0 : 1);
})();
