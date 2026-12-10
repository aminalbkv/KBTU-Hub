// Автотесты API сайта UMS (сервер стартует во временной папке, ваша ums.db не затрагивается). Запуск: node test.js  (сервер запускается сам на порту 3100)
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ums-'));
fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
fs.copyFileSync(path.join(__dirname, '..', 'src', 'server.js'), path.join(tmp, 'src', 'server.js'));
fs.cpSync(path.join(__dirname, '..', 'src', 'public'), path.join(tmp, 'src', 'public'), { recursive: true });
// Test-only demo passwords (not real passwords, used only inside the temporary test database)
const TEST_PW = { DEMO_STUDENT_PASSWORD: 'test-student-pw', DEMO_ADMIN_PASSWORD: 'test-admin-pw', DEMO_TEACHER_PASSWORD: 'test-teacher-pw' };
const PORT = 3100, B = `http://localhost:${PORT}`;
let srv;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function start() {
  srv = spawn('node', ['--no-warnings', 'src/server.js'], { cwd: tmp, env: { ...process.env, PORT, ...TEST_PW }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/'); return; } catch { await sleep(150); } }
  throw new Error('сервер не запустился');
}
const stop = () => new Promise((r) => { srv.once('exit', r); srv.kill(); });
async function call(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}
const login = async (email, password) => (await call('/api/login', { method: 'POST', body: { email, password } }));
const results = [];
async function test(name, fn) {
  try { const note = await fn(); results.push({ name, ok: true, note: note || '' }); }
  catch (e) { results.push({ name, ok: false, note: e.message }); }
}
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: ожидалось ${b}, получено ${a}`); };

(async () => {
  await start();
  let S, A, newId;
  await test('Сервер отдаёт главную страницу сайта', async () => {
    const r = await call('/'); eq(r.status, 200, 'статус');
    if (!r.text.includes('University Management System')) throw new Error('нет заголовка UMS'); return 'HTTP 200, HTML получен';
  });
  await test('Вход студента с верными данными', async () => {
    const r = await login('nurlima@ums.kz', TEST_PW.DEMO_STUDENT_PASSWORD); eq(r.status, 200, 'статус'); eq(r.json.user.role, 'student', 'роль'); S = r.json.token; return 'роль student, токен выдан';
  });
  await test('Вход администратора с верными данными', async () => {
    const r = await login('admin@ums.kz', TEST_PW.DEMO_ADMIN_PASSWORD); eq(r.status, 200, 'статус'); eq(r.json.user.role, 'admin', 'роль'); A = r.json.token; return 'роль admin, токен выдан';
  });
  await test('Вход с неверным паролем отклоняется', async () => { eq((await login('admin@ums.kz', 'wrong')).status, 401, 'статус'); return 'HTTP 401'; });
  await test('Несуществующий email и SQL-инъекция отклоняются', async () => {
    eq((await login('no@ums.kz', 'x')).status, 401, 'несуществующий');
    eq((await login("' OR '1'='1", "' OR '1'='1")).status, 401, 'инъекция'); return 'оба запроса: HTTP 401';
  });
  await test('Запрос без токена отклоняется', async () => { eq((await call('/api/requests')).status, 401, 'статус'); return 'HTTP 401'; });
  await test('Студент видит только свои заявки', async () => {
    const r = await call('/api/requests', { token: S }); eq(r.status, 200, 'статус'); eq(r.json.length, 3, 'количество'); return '3 заявки, все свои';
  });
  await test('Администратор видит все заявки', async () => { const r = await call('/api/requests', { token: A }); eq(r.status, 200, 'статус'); if (r.json.length < 3) throw new Error('мало заявок'); return r.json.length + ' заявки'; });
  await test('Студент создаёт заявку (статус Pending)', async () => {
    const r = await call('/api/requests', { method: 'POST', token: S, body: { request_type_id: 2, description: '<script>alert(1)</script>' } }); eq(r.status, 201, 'статус'); newId = r.json.id;
    const l = await call('/api/requests', { token: S }); const n = l.json.find((x) => x.id === newId);
    if (!n) throw new Error('заявка не появилась'); eq(n.status, 'Pending', 'статус заявки'); return 'создана #' + newId + ', статус Pending';
  });
  await test('Неверный тип заявки отклоняется', async () => { eq((await call('/api/requests', { method: 'POST', token: S, body: { request_type_id: 999 } })).status, 400, 'статус'); return 'HTTP 400'; });
  await test('Студент не может менять статус заявки', async () => { eq((await call(`/api/requests/${newId}/status`, { method: 'PATCH', token: S, body: { status: 'Approved' } })).status, 403, 'статус'); return 'HTTP 403'; });
  await test('Админ меняет статус, студент видит это (обе сессии одновременно)', async () => {
    eq((await call(`/api/requests/${newId}/status`, { method: 'PATCH', token: A, body: { status: 'Approved' } })).status, 200, 'смена');
    const l = await call('/api/requests', { token: S }); eq(l.json.find((x) => x.id === newId).status, 'Approved', 'статус у студента'); return 'Approved виден студенту';
  });
  await test('Неизвестный статус отклоняется', async () => { eq((await call(`/api/requests/${newId}/status`, { method: 'PATCH', token: A, body: { status: 'Foo' } })).status, 400, 'статус'); return 'HTTP 400'; });
  await test('Статистика администратора согласована с данными', async () => {
    const s = await call('/api/stats', { token: A }); const l = await call('/api/requests', { token: A });
    eq(s.status, 200, 'статус'); eq(s.json.total, l.json.length, 'total'); return 'всего ' + s.json.total + ' = длина списка';
  });
  await test('Студент не видит статистику', async () => { eq((await call('/api/stats', { token: S })).status, 403, 'статус'); return 'HTTP 403'; });
  await test('Список пользователей: админу можно, студенту нет', async () => {
    const a = await call('/api/users', { token: A }); eq(a.status, 200, 'админ'); if (a.json.some((u) => 'password_hash' in u)) throw new Error('утечка хеша пароля');
    eq((await call('/api/users', { token: S })).status, 403, 'студент'); return '200 / 403, хеши паролей не отдаются';
  });
  await test('Курсы студента загружаются', async () => { const r = await call('/api/my-courses', { token: S }); eq(r.status, 200, 'статус'); eq(r.json.length, 3, 'курсов'); return '3 курса'; });
  await test('Регистрация нового студента и вход', async () => {
    eq((await call('/api/register', { method: 'POST', body: { full_name: 'Тест Тестов', email: 'test@ums.kz', password: 'abcdef' } })).status, 201, 'регистрация');
    const r = await login('test@ums.kz', 'abcdef'); eq(r.status, 200, 'вход'); eq(r.json.user.role, 'student', 'роль'); return 'роль student';
  });
  await test('Регистрация: занятый email и короткий пароль отклоняются', async () => {
    eq((await call('/api/register', { method: 'POST', body: { full_name: 'X', email: 'test@ums.kz', password: 'abcdef' } })).status, 409, 'дубликат');
    eq((await call('/api/register', { method: 'POST', body: { full_name: 'X', email: 'z@ums.kz', password: '123' } })).status, 400, 'короткий пароль'); return 'HTTP 409 и 400';
  });
  await test('Данные сохраняются после перезапуска; старая сессия сбрасывается', async () => {
    await stop(); await start();
    eq((await call('/api/requests', { token: S })).status, 401, 'старый токен');
    const r = await login('nurlima@ums.kz', TEST_PW.DEMO_STUDENT_PASSWORD); eq(r.status, 200, 'новый вход');
    const l = await call('/api/requests', { token: r.json.token }); if (!l.json.find((x) => x.id === newId)) throw new Error('заявка пропала'); return 'заявка #' + newId + ' на месте; старый токен -> 401';
  });
  await stop();
  results.forEach((r, i) => console.log(`${String(i + 1).padStart(2)}. [${r.ok ? 'PASS' : 'FAIL'}] ${r.name} — ${r.note}`));
  const p = results.filter((r) => r.ok).length;
  console.log(`\nИтого: ${p}/${results.length} пройдено`);
  fs.writeFileSync('test-results.json', JSON.stringify(results, null, 2));
  process.exit(p === results.length ? 0 : 1);
})();
