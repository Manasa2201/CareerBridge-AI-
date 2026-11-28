USE careerbridge_ai;

CREATE TABLE IF NOT EXISTS learning_roadmaps (
    student_id      INT        NOT NULL,
    hours_per_week  INT        NOT NULL DEFAULT 8,
    started_at      TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id),
    CONSTRAINT fk_roadmaps_student FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS roadmap_topic_progress (
    student_id    INT          NOT NULL,
    skill_name    VARCHAR(60)  NOT NULL,
    topic_key     VARCHAR(80)  NOT NULL,
    completed_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id, skill_name, topic_key),
    CONSTRAINT fk_topic_progress_student FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

SET @student_id = 3;

SELECT r.hours_per_week, r.started_at, g.target_role_id
FROM learning_roadmaps r
LEFT JOIN student_career_goals g ON g.student_id = r.student_id
WHERE r.student_id = @student_id;

SELECT skill_name, COUNT(*) AS topics_done, MAX(completed_at) AS last_activity
FROM roadmap_topic_progress
WHERE student_id = @student_id
GROUP BY skill_name
ORDER BY last_activity DESC;

SELECT skill_name, topic_key, completed_at
FROM roadmap_topic_progress
WHERE student_id = @student_id
ORDER BY completed_at DESC;

SELECT s.skill_name, s.status, s.source, s.added_at, s.learned_at
FROM student_skills s
WHERE s.student_id = @student_id
ORDER BY s.added_at;

SELECT DATE(completed_at) AS day, COUNT(*) AS topics_completed
FROM roadmap_topic_progress
WHERE student_id = @student_id
GROUP BY DATE(completed_at)
ORDER BY day DESC;

SELECT st.student_id, st.full_name, COUNT(p.topic_key) AS topics_done, MAX(p.completed_at) AS last_activity
FROM students st
LEFT JOIN roadmap_topic_progress p ON p.student_id = st.student_id
GROUP BY st.student_id, st.full_name
ORDER BY topics_done DESC;

SELECT skill_name, COUNT(DISTINCT student_id) AS students_learning
FROM roadmap_topic_progress
GROUP BY skill_name
ORDER BY students_learning DESC;
