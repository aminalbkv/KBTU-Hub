# KBTU Hub — ER Diagram

```mermaid
erDiagram
    roles ||--o{ users : assigns
    users ||--o{ requests : submits
    request_types ||--o{ requests : categorizes
    statuses ||--o{ requests : defines
    departments ||--o{ courses : contains
    users o|--o{ courses : teaches
    users ||--o{ enrollments : registers
    courses ||--o{ enrollments : includes
    users ||--o{ course_grades : receives
    courses ||--o{ course_grades : contains
    users ||--o{ attestations : receives
    courses ||--o{ attestations : contains
    courses ||--o{ schedule_items : schedules
    users o|--o{ schedule_items : teaches
    users o|--o{ announcements : creates
    users o|--o{ video_lessons : uploads
    courses o|--o{ video_lessons : contains
    users o|--o{ notifications : receives
```

## Database Relationships

- One role can belong to many users.
- One department can contain many courses.
- Students and courses are connected through enrollments.
- Grades and attestations connect students with courses.
- Schedule items connect courses with teachers.
- Requests are connected to users, request types and statuses.

Primary keys uniquely identify records.
Foreign keys define relationships between tables.
