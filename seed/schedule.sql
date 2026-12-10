CREATE TABLE IF NOT EXISTS schedule_items (
    id SERIAL PRIMARY KEY,
    course_id INT NOT NULL REFERENCES courses(id),
    teacher_id INT REFERENCES users(id),
    day_of_week INT NOT NULL CHECK(day_of_week BETWEEN 1 AND 7),
    start_time VARCHAR(5) NOT NULL,
    end_time VARCHAR(5) NOT NULL,
    room VARCHAR(80),
    semester VARCHAR(30) DEFAULT '2026-Fall'
);
