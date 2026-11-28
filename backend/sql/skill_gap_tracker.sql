USE careerbridge_ai;

CREATE TABLE IF NOT EXISTS student_skills (
    skill_id    INT          NOT NULL AUTO_INCREMENT,
    student_id  INT          NOT NULL,
    skill_name  VARCHAR(60)  NOT NULL,
    source      VARCHAR(20)  NOT NULL DEFAULT 'manual',
    status      VARCHAR(10)  NOT NULL DEFAULT 'learned',
    added_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    learned_at  TIMESTAMP    NULL DEFAULT NULL,
    PRIMARY KEY (skill_id),
    UNIQUE KEY uq_student_skill (student_id, skill_name),
    CONSTRAINT fk_student_skills_student
        FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS student_career_goals (
    student_id      INT          NOT NULL,
    target_role_id  VARCHAR(60)  NOT NULL,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id),
    CONSTRAINT fk_career_goals_student
        FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS skill_gap_snapshots (
    snapshot_id       INT               NOT NULL AUTO_INCREMENT,
    student_id        INT               NOT NULL,
    role_id           VARCHAR(60)       NOT NULL,
    match_percentage  TINYINT UNSIGNED  NOT NULL,
    matched_core      TINYINT UNSIGNED  NOT NULL,
    total_core        TINYINT UNSIGNED  NOT NULL,
    matched_bonus     TINYINT UNSIGNED  NOT NULL,
    total_bonus       TINYINT UNSIGNED  NOT NULL,
    reason            VARCHAR(40)       NOT NULL DEFAULT 'recalculated',
    recorded_at       TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (snapshot_id),
    KEY idx_snapshots_student_role (student_id, role_id, recorded_at),
    CONSTRAINT fk_snapshots_student
        FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

SET @student_id = 3;
SET @role_id = 'full-stack-developer';

SELECT skill_id, skill_name, status, added_at, learned_at
FROM student_skills
WHERE student_id = @student_id
ORDER BY added_at, skill_id;

SELECT skill_name, added_at AS started_at, DATEDIFF(NOW(), added_at) AS days_learning
FROM student_skills
WHERE student_id = @student_id AND status = 'learning'
ORDER BY added_at;

SELECT target_role_id, updated_at
FROM student_career_goals
WHERE student_id = @student_id;

SELECT match_percentage, matched_core, total_core, reason, recorded_at
FROM skill_gap_snapshots
WHERE student_id = @student_id AND role_id = @role_id
ORDER BY recorded_at, snapshot_id;

SELECT r.resume_id, r.file_name, r.resume_score,
       JSON_EXTRACT(r.analysis_json, '$.technical_skills') AS resume_skills
FROM resumes r
WHERE r.student_id = @student_id
ORDER BY r.resume_id DESC
LIMIT 1;

SELECT st.student_id, st.full_name, g.target_role_id,
       (SELECT match_percentage FROM skill_gap_snapshots x
         WHERE x.student_id = st.student_id AND x.role_id = g.target_role_id
         ORDER BY snapshot_id DESC LIMIT 1) AS current_match
FROM students st
LEFT JOIN student_career_goals g ON g.student_id = st.student_id
ORDER BY current_match DESC;

SELECT skill_name, COUNT(*) AS students
FROM student_skills
WHERE status = 'learning'
GROUP BY skill_name
ORDER BY students DESC;

SELECT s.role_id, COUNT(*) AS job_ready_students
FROM skill_gap_snapshots s
JOIN (
    SELECT student_id, role_id, MAX(snapshot_id) AS last_id
    FROM skill_gap_snapshots
    GROUP BY student_id, role_id
) latest ON latest.last_id = s.snapshot_id
WHERE s.match_percentage >= 85
GROUP BY s.role_id
ORDER BY job_ready_students DESC;
