-- =====================================================================
-- BriefReady v3 Basic Auth TiDB Cloud Migration SQL (SAFE & IDEMPOTENT)
-- Run this in TiDB Cloud -> SQL Editor against database `briefready`.
-- ZERO ALTER TABLE needed. Preserves ALL 14 existing tables and data.
-- Adds 3 lightweight tables (17 tables total):
--   15. users         (Builder & Client accounts, PBKDF2-SHA256 hashed)
--   16. user_sessions (7-day opaque sessions, SHA-256 token hash)
--   17. user_projects (optional ownership link without touching `projects`)
-- =====================================================================

USE briefready;

-- 15. Basic user accounts (Builder / Client roles, NO OTP / NO T&C gate)
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) NOT NULL,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(200) NOT NULL,
    password_hash VARCHAR(256) NOT NULL,
    role VARCHAR(24) NOT NULL DEFAULT 'builder', -- 'builder' = Agency/Team, 'client' = Client
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    INDEX ix_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 16. Opaque session tokens (SHA-256 hashed at rest)
CREATE TABLE IF NOT EXISTS user_sessions (
    id VARCHAR(36) NOT NULL,
    user_id VARCHAR(36) NOT NULL,
    token_hash VARCHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_sessions_token_hash (token_hash),
    INDEX ix_user_sessions_user_id (user_id),
    CONSTRAINT fk_user_sessions_user
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 17. Optional project ownership link (preserves existing `projects` rows untouched)
CREATE TABLE IF NOT EXISTS user_projects (
    project_id VARCHAR(36) NOT NULL,
    user_id VARCHAR(36) NOT NULL,
    shared_with_email VARCHAR(200) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (project_id),
    INDEX ix_user_projects_user_id (user_id),
    CONSTRAINT fk_user_projects_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_projects_user
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Note: Demo accounts are automatically seeded securely by the FastAPI backend
-- using PBKDF2-HMAC-SHA256 on first call to /api/v1/auth/demo or /api/v1/auth/login:
--   Demo Builder: builder@briefready.demo / Demo@1234
--   Demo Client:  client@briefready.demo  / Demo@1234

-- Verify all 17 tables exist (14 previous + 3 new)
SHOW TABLES;
