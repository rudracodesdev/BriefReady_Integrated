-- BriefReady MySQL 8.0 Schema (UTF-8MB4 / InnoDB)
-- Team Kajazz — Round 1 Architecture Reference Implementation

CREATE DATABASE IF NOT EXISTS briefready
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE briefready;

CREATE TABLE IF NOT EXISTS projects (
    id VARCHAR(36) NOT NULL,
    name VARCHAR(200) NOT NULL,
    client_name VARCHAR(160) NULL,
    project_type VARCHAR(40) NOT NULL DEFAULT 'website',
    description TEXT NULL,
    draft_status VARCHAR(48) NOT NULL DEFAULT 'draft',
    current_version INT NOT NULL DEFAULT 0,
    baseline_version INT NOT NULL DEFAULT 1,
    mask_pii_default BOOLEAN NOT NULL DEFAULT TRUE,
    persist_redacted_only BOOLEAN NOT NULL DEFAULT FALSE,
    extraction_engine VARCHAR(64) NULL,
    fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
    readiness_score INT NOT NULL DEFAULT 0,
    risk_level VARCHAR(24) NOT NULL DEFAULT 'high',
    score_breakdown JSON NOT NULL,
    brief_title VARCHAR(240) NULL,
    brief_summary TEXT NULL,
    brief_markdown MEDIUMTEXT NULL,
    brief_edited_manually BOOLEAN NOT NULL DEFAULT FALSE,
    budget_amount DOUBLE NULL,
    budget_currency VARCHAR(12) NULL,
    target_deadline DATE NULL,
    content_owner VARCHAR(160) NULL,
    last_pii_summary JSON NULL,
    ai_disclosure JSON NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    INDEX ix_projects_draft_status (draft_status),
    INDEX ix_projects_project_type (project_type),
    INDEX ix_projects_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS source_messages (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    message_type VARCHAR(32) NOT NULL,
    sequence_number INT NOT NULL,
    sender_label VARCHAR(120) NULL,
    raw_text MEDIUMTEXT NOT NULL,
    redacted_text MEDIUMTEXT NOT NULL,
    content_hash VARCHAR(64) NOT NULL,
    idempotency_key VARCHAR(128) NULL,
    pii_summary JSON NOT NULL,
    extraction_engine VARCHAR(64) NOT NULL,
    fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
    fallback_reason VARCHAR(120) NULL,
    vague_terms_found JSON NOT NULL,
    processing_metadata JSON NOT NULL,
    created_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_source_messages_project_hash (project_id, content_hash),
    UNIQUE KEY uq_source_messages_project_idem (project_id, idempotency_key),
    INDEX ix_source_messages_project_id (project_id),
    INDEX ix_source_messages_sequence (project_id, sequence_number),
    CONSTRAINT fk_source_messages_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS requirement_findings (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    source_message_id VARCHAR(36) NULL,
    canonical_key VARCHAR(160) NOT NULL,
    category VARCHAR(40) NOT NULL,
    title VARCHAR(240) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(24) NOT NULL,
    priority VARCHAR(8) NOT NULL,
    phase VARCHAR(24) NOT NULL DEFAULT 'phase_1',
    is_scope_deferred BOOLEAN NOT NULL DEFAULT FALSE,
    is_scope_expansion BOOLEAN NOT NULL DEFAULT FALSE,
    is_gap_detected BOOLEAN NOT NULL DEFAULT FALSE,
    evidence_quote TEXT NULL,
    evidence_char_start INT NULL,
    evidence_char_end INT NULL,
    evidence_span_valid BOOLEAN NOT NULL DEFAULT FALSE,
    evidence_support_valid BOOLEAN NOT NULL DEFAULT FALSE,
    evidence_verified BOOLEAN NOT NULL DEFAULT FALSE,
    verification_reason TEXT NULL,
    vague_terms JSON NOT NULL,
    recommended_action VARCHAR(320) NOT NULL,
    origin VARCHAR(32) NOT NULL,
    needs_human_review BOOLEAN NOT NULL DEFAULT FALSE,
    human_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
    human_notes TEXT NULL,
    confidence DOUBLE NOT NULL DEFAULT 0.0,
    introduced_in_version INT NOT NULL DEFAULT 1,
    last_updated_version INT NOT NULL DEFAULT 1,
    evidence_history JSON NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_findings_project_canonical (project_id, canonical_key),
    INDEX ix_findings_project_id (project_id),
    INDEX ix_findings_status (status),
    INDEX ix_findings_priority (priority),
    CONSTRAINT fk_findings_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_findings_source_message
      FOREIGN KEY (source_message_id) REFERENCES source_messages(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS deliverable_items (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    source_finding_id VARCHAR(36) NULL,
    title VARCHAR(240) NOT NULL,
    details TEXT NULL,
    phase VARCHAR(24) NOT NULL DEFAULT 'phase_1',
    status VARCHAR(24) NOT NULL DEFAULT 'pending',
    owner VARCHAR(120) NULL,
    due_date DATE NULL,
    is_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    is_custom BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    INDEX ix_deliverables_project_id (project_id),
    CONSTRAINT fk_deliverables_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_deliverables_finding
      FOREIGN KEY (source_finding_id) REFERENCES requirement_findings(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS clarification_questions (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    finding_id VARCHAR(36) NULL,
    canonical_key VARCHAR(160) NULL,
    priority VARCHAR(8) NOT NULL,
    category VARCHAR(40) NOT NULL,
    question_text TEXT NOT NULL,
    rationale TEXT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'open',
    answer_text TEXT NULL,
    answered_by_message_id VARCHAR(36) NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    INDEX ix_questions_project_id (project_id),
    INDEX ix_questions_status (status),
    CONSTRAINT fk_questions_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_questions_finding
      FOREIGN KEY (finding_id) REFERENCES requirement_findings(id) ON DELETE SET NULL,
    CONSTRAINT fk_questions_message
      FOREIGN KEY (answered_by_message_id) REFERENCES source_messages(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS scope_alerts (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    alert_type VARCHAR(40) NOT NULL,
    severity VARCHAR(16) NOT NULL,
    title VARCHAR(240) NOT NULL,
    description TEXT NOT NULL,
    impact_summary TEXT NULL,
    related_finding_key VARCHAR(160) NULL,
    detected_in_version INT NOT NULL DEFAULT 1,
    is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
    resolution_note TEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    INDEX ix_alerts_project_id (project_id),
    INDEX ix_alerts_severity (severity),
    CONSTRAINT fk_alerts_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS brief_versions (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    version_number INT NOT NULL,
    trigger_type VARCHAR(32) NOT NULL,
    trigger_message_id VARCHAR(36) NULL,
    change_summary TEXT NOT NULL,
    readiness_score INT NOT NULL,
    risk_level VARCHAR(24) NOT NULL,
    confirmed_count INT NOT NULL DEFAULT 0,
    unclear_count INT NOT NULL DEFAULT 0,
    missing_count INT NOT NULL DEFAULT 0,
    snapshot_data JSON NOT NULL,
    diff_from_previous JSON NULL,
    created_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_brief_versions_project_version (project_id, version_number),
    INDEX ix_brief_versions_project_id (project_id),
    CONSTRAINT fk_brief_versions_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_brief_versions_message
      FOREIGN KEY (trigger_message_id) REFERENCES source_messages(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS review_profiles (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    profile_name VARCHAR(64) NOT NULL DEFAULT 'freelancer_standard',
    require_zero_p1_blockers BOOLEAN NOT NULL DEFAULT TRUE,
    require_deadline_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
    require_owner_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
    require_budget_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    require_acceptance_criteria BOOLEAN NOT NULL DEFAULT FALSE,
    require_zero_unverified_findings BOOLEAN NOT NULL DEFAULT TRUE,
    require_all_high_alerts_resolved BOOLEAN NOT NULL DEFAULT FALSE,
    min_readiness_score INT NOT NULL DEFAULT 60,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_review_profiles_project (project_id),
    CONSTRAINT fk_review_profiles_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS approval_events (
    id VARCHAR(36) NOT NULL,
    project_id VARCHAR(36) NOT NULL,
    version_number INT NOT NULL,
    decision VARCHAR(24) NOT NULL,
    approver_name VARCHAR(160) NOT NULL,
    approver_role VARCHAR(64) NOT NULL,
    notes TEXT NULL,
    blocker_snapshot JSON NOT NULL,
    readiness_score_at_decision INT NOT NULL,
    created_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    INDEX ix_approval_events_project_id (project_id),
    CONSTRAINT fk_approval_events_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
    created_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_share_links_token (token),
    INDEX ix_share_links_project_id (project_id),
    CONSTRAINT fk_share_links_project
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

-- Basic Auth & Per-Profile Isolation Tables (17 tables total)
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) NOT NULL,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(200) NOT NULL,
    password_hash VARCHAR(256) NOT NULL,
    role VARCHAR(24) NOT NULL DEFAULT 'builder',
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    INDEX ix_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
