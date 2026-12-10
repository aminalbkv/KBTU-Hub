const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const path = require('node:path');

const testPassword = process.env.DEMO_TEST_PASSWORD;
if (!testPassword) throw new Error('Set DEMO_TEST_PASSWORD in .env');

const db = new DatabaseSync(
    path.join(__dirname, '..', 'ums.db')
);

function hash(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    return salt + ':' +
        crypto.scryptSync(password, salt, 32).toString('hex');
}

const role = db.prepare(
    "SELECT id FROM roles WHERE name = 'student'"
).get();

const insert = db.prepare(`
    INSERT OR IGNORE INTO users
    (full_name, email, password_hash, role_id)
    VALUES (?, ?, ?, ?)
`);

let added = 0;

for (let i = 1; i <= 20; i++) {
    const result = insert.run(
        `Test Student ${i}`,
        `student${i}@example.test`,
        hash(testPassword),
        role.id
    );

    added += Number(result.changes);
}

console.log(`Added ${added} test students`);

db.close();
