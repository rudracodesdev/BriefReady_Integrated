-- =====================================================================
-- BriefReady v2 TiDB Cloud Migration SQL (SAFE & IDEMPOTENT)
-- Run this in TiDB Cloud -> SQL Editor against database `briefready`.
-- Preserves ALL 9 existing tables and ALL existing project data.
-- Adds 5 new tables:
--   1. share_links        (zero-login Client Approval links + SHA-256 seal)
--   2. project_sources    (multi-source threads, audio segments, wireframe pins)
--   3. change_requests    (post-approval "quick favor" detector log)
--   4. copilot_messages   (persistent Advisory Sandbox copilot chat history)
--   5. project_dod_items  (persistent testable Definition of Done checks)
-- =====================================================================

USE briefready;

-- 1. Zero-login shareable client approval portal + SHA-256 lock seal
CREATE TABLE IF NOT EXISTS share_links (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    token VARCHAR(96) NOT NULL,
    version_number INT NOT NULL DEFAULT 1,
    snapshot_payload JSON NOT NULL,
    lock_hash VARCHAR(64) NOT NULL,
    is_locked BOOLEAN NOT NULL DEFAULT FALSE,
    client_signer_name VARCHAR(160) NULL,
    client_signer_email VARCHAR(200) NULL,
    client_answers JSON NOT NULL,
    signed_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_share_links_token (token),
    INDEX ix_share_links_project_id (project_id),
    CONSTRAINT fk_share_links_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Multi-source thread merger, timestamped audio segments & wireframe spatial pins
CREATE TABLE IF NOT EXISTS project_sources (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    label VARCHAR(160) NOT NULL,
    source_type VARCHAR(32) NOT NULL DEFAULT 'text',
    extracted_text MEDIUMTEXT NOT NULL,
    audio_segments JSON NOT NULL,
    spatial_pins JSON NOT NULL,
    extraction_engine VARCHAR(64) NOT NULL DEFAULT 'local',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX ix_project_sources_project_id (project_id),
    CONSTRAINT fk_project_sources_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Post-approval change request ("quick favor") detector log
CREATE TABLE IF NOT EXISTS change_requests (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    message_text MEDIUMTEXT NOT NULL,
    is_out_of_scope BOOLEAN NOT NULL DEFAULT FALSE,
    additions JSON NOT NULL,
    draft_replies JSON NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'flagged',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX ix_change_requests_project_id (project_id),
    CONSTRAINT fk_change_requests_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Persistent Scope Negotiation Copilot chat history (Advisory Sandbox ONLY)
CREATE TABLE IF NOT EXISTS copilot_messages (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    role VARCHAR(16) NOT NULL,
    content MEDIUMTEXT NOT NULL,
    engine VARCHAR(64) NULL,
    advisory_only BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX ix_copilot_messages_project_id (project_id),
    CONSTRAINT fk_copilot_messages_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Persistent Testable Definition of Done (pass/fail acceptance criteria)
CREATE TABLE IF NOT EXISTS project_dod_items (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    title VARCHAR(240) NOT NULL,
    pass_fail_check TEXT NOT NULL,
    passed BOOLEAN NOT NULL DEFAULT FALSE,
    is_custom BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX ix_project_dod_items_project_id (project_id),
    CONSTRAINT fk_project_dod_items_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Verify all 14 tables exist (9 original + 5 new)
SHOW TABLES;
