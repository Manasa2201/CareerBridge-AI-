USE careerbridge_ai;

CREATE TABLE IF NOT EXISTS admins (
    admin_id         INT           NOT NULL AUTO_INCREMENT,
    full_name        VARCHAR(100)  NOT NULL,
    email            VARCHAR(150)  NOT NULL,
    password         VARCHAR(255)  NOT NULL,
    role             VARCHAR(30)   NOT NULL DEFAULT 'placement_officer',
    is_active        BOOLEAN       NOT NULL DEFAULT 1,
    failed_attempts  INT           NOT NULL DEFAULT 0,
    locked_until     TIMESTAMP     NULL DEFAULT NULL,
    last_login_at    TIMESTAMP     NULL DEFAULT NULL,
    must_change_password BOOLEAN   NOT NULL DEFAULT 0,
    created_by       INT           NULL DEFAULT NULL,
    created_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (admin_id),
    UNIQUE KEY uq_admin_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

SELECT admin_id, full_name, email, role, is_active, must_change_password, failed_attempts, locked_until, last_login_at, created_by, created_at
FROM admins
ORDER BY admin_id;

SELECT COUNT(*) AS students, (SELECT COUNT(DISTINCT student_id) FROM resumes) AS with_resume
FROM students;

SELECT status, COUNT(*) AS applications
FROM job_applications
GROUP BY status;

SELECT COUNT(DISTINCT student_id) AS students_placed
FROM job_applications
WHERE status = 'offered';

ALTER TABLE admins ADD COLUMN password_changed_at TIMESTAMP NULL DEFAULT NULL;

SELECT admin_id, full_name, email, role, last_login_at, password_changed_at
FROM admins
ORDER BY last_login_at DESC;

CREATE TABLE IF NOT EXISTS placement_settings (
    settings_id INT PRIMARY KEY,
    default_min_cgpa DECIMAL(3,1) NULL,
    default_batches VARCHAR(60) NULL,
    updated_by INT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

SELECT settings_id, default_min_cgpa, default_batches, updated_by, updated_at
FROM placement_settings;

CREATE TABLE IF NOT EXISTS admin_chat_conversations (
    conversation_id INT AUTO_INCREMENT PRIMARY KEY,
    admin_id INT NOT NULL,
    title VARCHAR(120) NOT NULL DEFAULT 'New chat',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_admin_chat_admin (admin_id)
);

CREATE TABLE IF NOT EXISTS admin_chat_messages (
    message_id INT AUTO_INCREMENT PRIMARY KEY,
    conversation_id INT NOT NULL,
    role VARCHAR(10) NOT NULL,
    content TEXT NOT NULL,
    result_json LONGTEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_admin_chat_conv (conversation_id)
);

SELECT c.conversation_id, a.full_name, c.title, c.updated_at, COUNT(m.message_id) AS messages
FROM admin_chat_conversations c
JOIN admins a ON a.admin_id = c.admin_id
LEFT JOIN admin_chat_messages m ON m.conversation_id = c.conversation_id
GROUP BY c.conversation_id, a.full_name, c.title, c.updated_at
ORDER BY c.updated_at DESC;

