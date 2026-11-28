USE careerbridge_ai;

CREATE TABLE IF NOT EXISTS job_postings (
    job_id            INT           NOT NULL AUTO_INCREMENT,
    title             VARCHAR(150)  NOT NULL,
    company           VARCHAR(150)  NOT NULL,
    job_type          VARCHAR(20)   NOT NULL,
    location          VARCHAR(100)  NOT NULL,
    work_mode         VARCHAR(20)   NOT NULL,
    compensation      VARCHAR(60)   NULL,
    duration          VARCHAR(40)   NULL,
    description       TEXT          NOT NULL,
    responsibilities  TEXT          NULL,
    required_skills   TEXT          NOT NULL,
    preferred_skills  TEXT          NULL,
    min_cgpa          DECIMAL(3,1)  NULL,
    eligible_batches  VARCHAR(60)   NULL,
    openings          INT           NOT NULL DEFAULT 1,
    apply_deadline    DATE          NOT NULL,
    status            VARCHAR(10)   NOT NULL DEFAULT 'open',
    is_sample         BOOLEAN       NOT NULL DEFAULT 0,
    created_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (job_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS job_applications (
    application_id    INT          NOT NULL AUTO_INCREMENT,
    job_id            INT          NOT NULL,
    student_id        INT          NOT NULL,
    resume_id         INT          NULL,
    status            VARCHAR(20)  NOT NULL DEFAULT 'applied',
    cover_note        TEXT         NULL,
    match_percentage  INT          NULL,
    applied_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (application_id),
    UNIQUE KEY uq_job_student (job_id, student_id),
    CONSTRAINT fk_applications_job FOREIGN KEY (job_id) REFERENCES job_postings (job_id) ON DELETE CASCADE,
    CONSTRAINT fk_applications_student FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE,
    CONSTRAINT fk_applications_resume FOREIGN KEY (resume_id) REFERENCES resumes (resume_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS application_events (
    event_id        INT           NOT NULL AUTO_INCREMENT,
    application_id  INT           NOT NULL,
    status          VARCHAR(20)   NOT NULL,
    note            VARCHAR(300)  NULL,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (event_id),
    CONSTRAINT fk_events_application FOREIGN KEY (application_id) REFERENCES job_applications (application_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS saved_jobs (
    student_id  INT        NOT NULL,
    job_id      INT        NOT NULL,
    saved_at    TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id, job_id),
    CONSTRAINT fk_saved_student FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE,
    CONSTRAINT fk_saved_job FOREIGN KEY (job_id) REFERENCES job_postings (job_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

SET @student_id = 3;

SELECT job_id, title, company, job_type, location, work_mode, apply_deadline, status, is_sample
FROM job_postings
WHERE status = 'open' AND apply_deadline >= CURDATE()
ORDER BY apply_deadline;

SELECT a.application_id, j.title, j.company, a.status, a.match_percentage, a.applied_at, a.updated_at
FROM job_applications a
JOIN job_postings j ON j.job_id = a.job_id
WHERE a.student_id = @student_id
ORDER BY a.applied_at DESC;

SELECT e.application_id, e.status, e.note, e.created_at
FROM application_events e
JOIN job_applications a ON a.application_id = e.application_id
WHERE a.student_id = @student_id
ORDER BY e.application_id, e.event_id;

SELECT j.title, j.company, s.saved_at
FROM saved_jobs s
JOIN job_postings j ON j.job_id = s.job_id
WHERE s.student_id = @student_id
ORDER BY s.saved_at DESC;

SELECT j.job_id, j.title, j.company, COUNT(a.application_id) AS applicants,
       SUM(a.status = 'shortlisted') AS shortlisted,
       SUM(a.status = 'interview') AS interviews,
       SUM(a.status = 'offered') AS offers
FROM job_postings j
LEFT JOIN job_applications a ON a.job_id = j.job_id AND a.status <> 'withdrawn'
GROUP BY j.job_id, j.title, j.company
ORDER BY applicants DESC;

SELECT st.full_name, st.email, a.status, a.match_percentage, a.applied_at
FROM job_applications a
JOIN students st ON st.student_id = a.student_id
WHERE a.job_id = 1 AND a.status <> 'withdrawn'
ORDER BY a.match_percentage DESC;

SELECT status, COUNT(*) AS applications
FROM job_applications
GROUP BY status
ORDER BY applications DESC;

SELECT COUNT(DISTINCT student_id) AS students_placed
FROM job_applications
WHERE status = 'offered';

ALTER TABLE job_postings ADD COLUMN apply_url VARCHAR(500) NULL DEFAULT NULL;
ALTER TABLE job_postings ADD COLUMN source VARCHAR(60) NULL DEFAULT NULL;

SELECT job_id, title, company, source, apply_url
FROM job_postings
WHERE apply_url IS NOT NULL
ORDER BY created_at DESC;
