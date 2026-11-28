ALTER TABLE students ADD COLUMN failed_attempts INT NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN locked_until TIMESTAMP NULL DEFAULT NULL;
ALTER TABLE students ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT 0;

SELECT student_id, full_name, email, failed_attempts, locked_until, must_change_password
FROM students
ORDER BY created_at DESC;

SELECT student_id, full_name, email, locked_until
FROM students
WHERE locked_until IS NOT NULL AND locked_until > UTC_TIMESTAMP();
