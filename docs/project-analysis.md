# KBTU Hub — Project Analysis

## 1. Aim

The aim of KBTU Hub is to develop a University Management System that
simplifies academic and administrative processes by providing a
centralized platform for students, teachers and administrators.

## 2. Objectives

- Provide role-based access for students, teachers and administrators.
- Allow students to submit and track university requests.
- Enable administrators to manage users, courses and requests.
- Allow teachers and administrators to manage academic assessments.
- Calculate GPA using course credits and grade points.
- Provide student search and course search functionality.
- Display schedules, announcements, notifications and video lesson links.
- Support Russian, English and Kazakh interface languages.
- Store application data securely using SQLite, with PostgreSQL support.

## 3. Competitor Analysis

The following systems are considered as reference solutions.

| System | Main strengths | Comparison with KBTU Hub |
|---|---|---|
| Moodle | Learning management, assignments and course resources | KBTU Hub focuses more on university administration, student requests and academic records. |
| Canvas LMS | Course management, learning materials and communication | KBTU Hub combines academic information with administrative functions in one application. |
| University student portals | Student records, schedules and administrative services | KBTU Hub provides a role-based interface with request tracking, GPA calculation and multilingual support. |

### Competitive Advantage

KBTU Hub combines student services, academic information and
administrative tools in one system. Its main focus is convenient
interaction between students, teachers and administrators.

## 4. SWOT Analysis

### Strengths
- Three user roles with different permissions.
- Student request management and tracking.
- GPA calculation and academic assessment features.
- Russian, English and Kazakh interface languages.
- SQLite by default and PostgreSQL support.

### Weaknesses
- The system is a student project and has a limited feature set.
- Some interface translations may be incomplete.
- Video lessons are provided through external links.

### Opportunities
- Integration with university information systems.
- Adding attendance tracking and more academic reports.
- Improving mobile accessibility.
- Expanding notifications and communication features.

### Threats
- Security risks if the system is deployed without proper production configuration.
- Changes in university requirements.
- Competition from established learning management systems.
- Data loss if database backups are not maintained.

## 5. Use Case Diagram

```mermaid
flowchart TB
    Student[Student]
    Teacher[Teacher]
    Admin[Administrator]

    subgraph System[KBTU Hub — University Management System]
        Login([Log in])
        Register([Register])
        ViewCourses([View courses])
        ViewSchedule([View schedule])
        Search([Search students, teachers and courses])
        GPA([Calculate GPA])
        Request([Submit and track requests])
        Grades([Manage grades and attestations])
        Announcements([View announcements and notifications])
        Users([Manage users])
        Courses([Manage courses])
        Requests([Process student requests])
        Reports([View administration statistics])
    end

    Student --> Login
    Student --> Register
    Student --> ViewCourses
    Student --> ViewSchedule
    Student --> Search
    Student --> GPA
    Student --> Request
    Student --> Announcements

    Teacher --> Login
    Teacher --> ViewCourses
    Teacher --> ViewSchedule
    Teacher --> Search
    Teacher --> Grades
    Teacher --> Announcements

    Admin --> Login
    Admin --> Users
    Admin --> Courses
    Admin --> Requests
    Admin --> Grades
    Admin --> Reports
    Admin --> Announcements
end