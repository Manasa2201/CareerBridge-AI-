USE careerbridge_ai;

ALTER TABLE job_postings ADD COLUMN min_skill_match INT NOT NULL DEFAULT 0;
ALTER TABLE job_applications ADD COLUMN assessment_score INT NULL DEFAULT NULL;

CREATE TABLE IF NOT EXISTS job_assessments (
    assessment_id          INT        NOT NULL AUTO_INCREMENT,
    job_id                 INT        NOT NULL,
    is_published           BOOLEAN    NOT NULL DEFAULT 0,
    pass_percentage        INT        NOT NULL DEFAULT 60,
    time_limit_minutes     INT        NOT NULL DEFAULT 20,
    max_attempts           INT        NOT NULL DEFAULT 2,
    retake_wait_hours      INT        NOT NULL DEFAULT 24,
    questions_per_attempt  INT        NULL,
    updated_by             INT        NULL,
    created_at             TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at             TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (assessment_id),
    UNIQUE KEY uq_assessment_job (job_id),
    CONSTRAINT fk_assessments_job FOREIGN KEY (job_id)
        REFERENCES job_postings (job_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS assessment_questions (
    question_id    INT          NOT NULL AUTO_INCREMENT,
    assessment_id  INT          NOT NULL,
    position       INT          NOT NULL DEFAULT 0,
    question_text  TEXT         NOT NULL,
    options_json   TEXT         NOT NULL,
    correct_index  INT          NOT NULL,
    skill          VARCHAR(60)  NULL,
    explanation    TEXT         NULL,
    source         VARCHAR(10)  NOT NULL DEFAULT 'manual',
    PRIMARY KEY (question_id),
    CONSTRAINT fk_questions_assessment FOREIGN KEY (assessment_id)
        REFERENCES job_assessments (assessment_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS assessment_attempts (
    attempt_id            INT          NOT NULL AUTO_INCREMENT,
    assessment_id         INT          NOT NULL,
    job_id                INT          NOT NULL,
    student_id            INT          NOT NULL,
    attempt_no            INT          NOT NULL,
    status                VARCHAR(12)  NOT NULL DEFAULT 'in_progress',
    started_at            TIMESTAMP    NOT NULL,
    expires_at            TIMESTAMP    NOT NULL,
    submitted_at          TIMESTAMP    NULL,
    auto_submitted        BOOLEAN      NOT NULL DEFAULT 0,
    pass_percentage       INT          NOT NULL,
    total_questions       INT          NOT NULL,
    correct_count         INT          NULL,
    score_percentage      INT          NULL,
    paper_json            LONGTEXT     NOT NULL,
    answers_json          TEXT         NULL,
    skill_breakdown_json  TEXT         NULL,
    violations            INT          NOT NULL DEFAULT 0,
    end_reason            VARCHAR(20)  NULL,
    PRIMARY KEY (attempt_id),
    KEY idx_attempts_student_test (student_id, assessment_id),
    CONSTRAINT fk_attempts_assessment FOREIGN KEY (assessment_id)
        REFERENCES job_assessments (assessment_id) ON DELETE CASCADE,
    CONSTRAINT fk_attempts_job FOREIGN KEY (job_id)
        REFERENCES job_postings (job_id) ON DELETE CASCADE,
    CONSTRAINT fk_attempts_student FOREIGN KEY (student_id)
        REFERENCES students (student_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

SET @student_id = 3;
SET @job_id = 1;

SELECT j.job_id, j.title, j.company, a.is_published, a.pass_percentage, a.time_limit_minutes,
       a.max_attempts, a.retake_wait_hours, COUNT(q.question_id) AS questions
FROM job_postings j
JOIN job_assessments a ON a.job_id = j.job_id
LEFT JOIN assessment_questions q ON q.assessment_id = a.assessment_id
GROUP BY j.job_id, j.title, j.company, a.is_published, a.pass_percentage, a.time_limit_minutes,
         a.max_attempts, a.retake_wait_hours
ORDER BY j.job_id;

SELECT q.position, q.question_text, q.options_json, q.correct_index, q.skill, q.source
FROM assessment_questions q
JOIN job_assessments a ON a.assessment_id = q.assessment_id
WHERE a.job_id = @job_id
ORDER BY q.position, q.question_id;

SELECT t.attempt_no, j.title, t.status, t.score_percentage, t.pass_percentage,
       t.correct_count, t.total_questions, t.auto_submitted, t.started_at, t.submitted_at
FROM assessment_attempts t
JOIN job_postings j ON j.job_id = t.job_id
WHERE t.student_id = @student_id
ORDER BY t.attempt_id DESC;

SELECT st.full_name, st.email, MAX(t.score_percentage) AS best_score, COUNT(*) AS attempts,
       MAX(t.status = 'passed') AS passed
FROM assessment_attempts t
JOIN students st ON st.student_id = t.student_id
WHERE t.job_id = @job_id AND t.status <> 'in_progress'
GROUP BY st.student_id, st.full_name, st.email
ORDER BY best_score DESC;

SELECT j.title, COUNT(DISTINCT t.student_id) AS students_taken,
       COUNT(DISTINCT CASE WHEN t.status = 'passed' THEN t.student_id END) AS students_passed,
       ROUND(AVG(t.score_percentage)) AS average_score
FROM assessment_attempts t
JOIN job_postings j ON j.job_id = t.job_id
WHERE t.status <> 'in_progress'
GROUP BY j.job_id, j.title
ORDER BY students_taken DESC;

SELECT st.full_name, j.title, a.match_percentage, a.assessment_score, a.status
FROM job_applications a
JOIN students st ON st.student_id = a.student_id
JOIN job_postings j ON j.job_id = a.job_id
WHERE a.assessment_score IS NOT NULL
ORDER BY a.assessment_score DESC;
