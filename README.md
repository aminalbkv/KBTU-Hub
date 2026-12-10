# KBTU Hub — University Management System

| | |
|---|---|
| **Lecture time** | _[e.g. Monday 10:00]_ |
| **Group** | _[group number and name]_ |
| **Team number** | 6 |
| **Project name** | KBTU Hub — University Management System |

## Team

| Student ID | GitHub username | Contribution |
|---|---|---|
| _[your ID]_ | _[@username]_ | Backend and frontend: Node.js server, login and roles, student / teacher / admin panels |
| 25B152271 | @aminalbkv | Database: PostgreSQL schema, relationships, 20 test users, student schedule, ER diagram |
| _[ID]_ | _[@username]_ | _[contribution]_ |

## What the system does

KBTU Hub is a web companion to the university student portal. It has three roles:

- **Student** — sends requests (transcript, course change, dormitory, certificate) and follows their status; sees courses, schedule, GPA (credit-weighted, 4.0 scale) and Attestation 1 / 2 scores; has a GPA calculator, announcements, notifications and video lessons.
- **Teacher** — sees their schedule, courses and student lists; enters attestation scores and final grades for their courses.
- **Administrator** — reviews all requests and changes their status, manages users (add, change role, block) and courses (add, edit, assign a teacher), sees request statistics, and can switch the database between SQLite and PostgreSQL.

## How to run

Requirements: **Node.js 22.5 or newer** (uses the built-in `node:sqlite`, no `npm install` needed for SQLite).

```bash
git clone https://github.com/aminalbkv/KBTU-Hub.git
cd KBTU-Hub
cp .env.example .env        # then set your own demo passwords in .env
node src/server.js
```

Open http://localhost:3000. On the first run an SQLite file `ums.db` is created in the project root with demo data. To add 20 test students, run `node seed/add_test_users.js` once.

Optional PostgreSQL: run `npm install pg`, prepare the database with `ums_postgres.sql` and `seed/schedule.sql`, then connect from Admin → Database.

Tests (run on a temporary database, your `ums.db` is not touched):

```bash
node tests/test.js
node tests/test-students.js
```

## Demo components status

| Component | Status | Where |
|---|---|---|
| 5+ functions | ✅ Done | Requests with statuses, GPA and attestations, schedule, user management, course management, announcements, notifications, video lessons |
| Multi-language | ✅ Done | RU / EN / KZ switch in the side menu (some system messages stay in Russian) |
| Search | ✅ Done | Search for students, teachers and courses |
| Admin panel | ✅ Done | Requests, users, courses, statistics, database settings |

## Repository structure

```
src/        source code (server.js, public/index.html)
seed/       demo data (20 test students, schedule table)
tests/      automated API tests
docs/       aim, objectives, competitors, SWOT, use-case diagram, ER diagram, database notes
AI_USAGE.md how we used AI
```
