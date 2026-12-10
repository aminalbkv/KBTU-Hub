# Use-case diagram

```mermaid
flowchart LR
  S([Student])
  T([Teacher])
  A([Administrator])

  subgraph KBTU Hub
    UC1(Log in / register)
    UC2(Send a request)
    UC3(Track request status)
    UC4(View courses and schedule)
    UC5(View GPA and attestations)
    UC6(Use GPA calculator)
    UC7(Read announcements and notifications)
    UC8(Watch video lessons)
    UC9(View student lists)
    UC10(Enter attestations and grades)
    UC11(Change request status)
    UC12(Manage users)
    UC13(Manage courses and assign teachers)
    UC14(View request statistics)
    UC15(Search students, teachers, courses)
    UC16(Switch database SQLite / PostgreSQL)
  end

  S --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7 & UC8
  T --- UC1 & UC4 & UC7 & UC9 & UC10 & UC15
  A --- UC1 & UC10 & UC11 & UC12 & UC13 & UC14 & UC15 & UC16
```
