# KBTU Hub — Database Design

## Database Overview

The system uses SQLite and supports PostgreSQL.

The current SQLite database contains 14 application tables.

| Table | Purpose |
|---|---|
| roles | User roles |
| users | User accounts |
| request_types | Types of student requests |
| statuses | Request statuses |
| requests | Student requests |
| departments | University departments |
| courses | Academic courses |
| enrollments | Student course registrations |
| course_grades | Student grades and GPA data |
| attestations | Assessment results |
| schedule_items | Class schedules |
| announcements | University announcements |
| video_lessons | Educational videos |
| notifications | User notifications |

## Database Security

- Passwords are hashed using scrypt.
- User emails must be unique.
- Foreign keys define relationships between tables.
- Database configuration files are excluded from Git.

## Test Data

The seed/add_test_users.js script creates 20
fictional student accounts for local testing.

Run after initializing the SQLite database:

node seed/add_test_users.js

## Student Schedule

The schedule_items table stores courses, teachers,
days of the week, class times, rooms and semesters.

The server provides the following endpoints:

- GET /api/schedule
- POST /api/schedule
- DELETE /api/schedule/:id

