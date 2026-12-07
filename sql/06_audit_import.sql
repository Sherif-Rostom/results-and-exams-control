-- ============================================================================
-- 06_audit_import.sql
-- System: Result and Exam Control
-- Domain: Audit & Import (import_batches, audit_logs)
-- ============================================================================

CREATE TABLE IF NOT EXISTS import_batches (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    batch_code VARCHAR(80) UNIQUE NOT NULL,
    source_system VARCHAR(80) NOT NULL,
    target_table VARCHAR(80),
    records_total INT NOT NULL DEFAULT 0,
    records_inserted INT NOT NULL DEFAULT 0,
    records_updated INT NOT NULL DEFAULT 0,
    records_skipped INT NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'completed',
    initiated_by_user_id BIGINT,
    notes TEXT,
    legacy_batch_ref VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_import_batches_source_system ON import_batches(source_system);
CREATE INDEX IF NOT EXISTS idx_import_batches_target_table ON import_batches(target_table);
CREATE INDEX IF NOT EXISTS idx_import_batches_status ON import_batches(status);
CREATE INDEX IF NOT EXISTS idx_import_batches_initiated_by ON import_batches(initiated_by_user_id);
CREATE INDEX IF NOT EXISTS idx_import_batches_legacy_ref ON import_batches(legacy_batch_ref);

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_user_id BIGINT,
    action_type VARCHAR(50) NOT NULL,
    entity_table VARCHAR(80) NOT NULL,
    entity_id BIGINT,
    old_values JSONB,
    new_values JSONB,
    ip_address VARCHAR(45),
    legacy_record_ref VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_user_id ON audit_logs(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_type ON audit_logs(action_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_table, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_legacy_ref ON audit_logs(legacy_record_ref);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);
