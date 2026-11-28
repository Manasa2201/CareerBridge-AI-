USE careerbridge_ai;

CREATE TABLE IF NOT EXISTS chat_conversations (
    conversation_id  INT           NOT NULL AUTO_INCREMENT,
    student_id       INT           NOT NULL,
    title            VARCHAR(120)  NOT NULL DEFAULT 'New chat',
    created_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (conversation_id),
    KEY idx_conversations_student (student_id, updated_at),
    CONSTRAINT fk_conversations_student FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS chat_messages (
    message_id       INT          NOT NULL AUTO_INCREMENT,
    conversation_id  INT          NOT NULL,
    role             VARCHAR(10)  NOT NULL,
    content          TEXT         NOT NULL,
    created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (message_id),
    KEY idx_messages_conversation (conversation_id, message_id),
    CONSTRAINT fk_messages_conversation FOREIGN KEY (conversation_id) REFERENCES chat_conversations (conversation_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

SET @student_id = 3;

SELECT conversation_id, title, created_at, updated_at
FROM chat_conversations
WHERE student_id = @student_id
ORDER BY updated_at DESC;

SELECT m.conversation_id, m.role, LEFT(m.content, 120) AS preview, m.created_at
FROM chat_messages m
JOIN chat_conversations c ON c.conversation_id = m.conversation_id
WHERE c.student_id = @student_id
ORDER BY m.conversation_id, m.message_id;

SELECT st.full_name, COUNT(m.message_id) AS questions_asked
FROM students st
JOIN chat_conversations c ON c.student_id = st.student_id
JOIN chat_messages m ON m.conversation_id = c.conversation_id AND m.role = 'user'
GROUP BY st.student_id, st.full_name
ORDER BY questions_asked DESC;
