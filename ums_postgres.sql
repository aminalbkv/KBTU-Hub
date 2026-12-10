-- UMS: схема и тестовые данные для PostgreSQL (pgAdmin)
-- Выполнять в Query Tool, подключившись к базе ums_db

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- для хеширования паролей

DROP TABLE IF EXISTS enrollments, requests, courses, departments,
                     statuses, request_types, users, roles CASCADE;

CREATE TABLE roles (
  id   SERIAL PRIMARY KEY,
  name VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  full_name     VARCHAR(100) NOT NULL,
  email         VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role_id       INT NOT NULL REFERENCES roles(id),
  status        VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at    TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE request_types (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(50) NOT NULL,
  description TEXT
);

CREATE TABLE statuses (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(30) NOT NULL,
  description TEXT
);

CREATE TABLE requests (
  id              SERIAL PRIMARY KEY,
  user_id         INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_type_id INT NOT NULL REFERENCES request_types(id),
  status_id       INT NOT NULL REFERENCES statuses(id),
  description     TEXT,
  created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE departments (
  id      SERIAL PRIMARY KEY,
  name    VARCHAR(100) NOT NULL,
  faculty VARCHAR(100)
);

CREATE TABLE courses (
  id            SERIAL PRIMARY KEY,
  title         VARCHAR(100) NOT NULL,
  code          VARCHAR(20) NOT NULL UNIQUE,
  credits       INT NOT NULL CHECK (credits > 0),
  department_id INT NOT NULL REFERENCES departments(id),
  teacher_id    INT REFERENCES users(id)
);

CREATE TABLE enrollments (
  id              SERIAL PRIMARY KEY,
  user_id         INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id       INT NOT NULL REFERENCES courses(id),
  enrollment_date DATE NOT NULL,
  status          VARCHAR(20) NOT NULL DEFAULT 'active',
  UNIQUE (user_id, course_id)
);

CREATE INDEX idx_requests_user   ON requests(user_id);
CREATE INDEX idx_requests_status ON requests(status_id);

-- ---------- тестовые данные ----------
INSERT INTO roles(name) VALUES ('student'), ('admin'), ('teacher');

INSERT INTO statuses(name, description) VALUES
 ('Pending',   'Ожидает рассмотрения'),
 ('In Review', 'На проверке'),
 ('Approved',  'Одобрено'),
 ('Rejected',  'Отклонено');

INSERT INTO request_types(name, description) VALUES
 ('Transcript Request',  'Справка об оценках'),
 ('Course Change',       'Смена курса'),
 ('Dormitory Request',   'Заявка на общежитие'),
 ('Certificate Request', 'Запрос справки'),
 ('Other Request',       'Другое');

INSERT INTO departments(name, faculty) VALUES
 ('Информатика', 'Факультет ИТ'),
 ('Экономика',   'Бизнес-школа');

INSERT INTO courses(title, code, credits, department_id) VALUES
 ('Базы данных',    'CS201', 5, 1),
 ('Веб-разработка', 'CS230', 4, 1),
 ('Микроэкономика', 'EC101', 3, 2);

INSERT INTO users(full_name, email, password_hash, role_id) VALUES
 ('Нурлима Ахметова', 'nurlima@ums.kz', crypt(gen_random_uuid()::text, gen_salt('bf')), 1),
 ('Администратор',    'admin@ums.kz',   crypt(gen_random_uuid()::text,   gen_salt('bf')), 2),
 ('Айгерим Сериккызы', 'teacher@ums.kz', crypt(gen_random_uuid()::text, gen_salt('bf')), 3);

UPDATE courses SET teacher_id = 3;  -- преподаватель ведёт все тестовые курсы

INSERT INTO enrollments(user_id, course_id, enrollment_date) VALUES
 (1, 1, '2026-09-01'), (1, 2, '2026-09-01'), (1, 3, '2026-09-01');

INSERT INTO requests(user_id, request_type_id, status_id, description, created_at) VALUES
 (1, 1, 3, 'Для визы',                '2026-10-28'),
 (1, 2, 2, 'Перейти на CS230',        '2026-10-25'),
 (1, 3, 1, 'Нужно место в общежитии', '2026-10-20');

-- ---------- проверка ----------
SELECT r.id, u.full_name, t.description AS type, s.description AS status
FROM requests r
JOIN users u ON u.id = r.user_id
JOIN request_types t ON t.id = r.request_type_id
JOIN statuses s ON s.id = r.status_id;

