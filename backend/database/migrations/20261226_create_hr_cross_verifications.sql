-- ==============================================================================
-- Golden Leaf Finance — Database Migration: HR Customer Cross-Verification
-- Migration: 20261226_create_hr_cross_verifications
-- Preserves all original customer, nominee, group & loan tables unchanged.
-- Stores ONLY independent HR cross-verification state & immutable audit logs.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS hr_cross_verifications (
    record_key VARCHAR(128) PRIMARY KEY,
    loan_type VARCHAR(32) NOT NULL CHECK (loan_type IN ('GROUP_LOAN', 'GOLD_LOAN', 'BUSINESS_LOAN')),
    record_id VARCHAR(64) NOT NULL,
    group_id VARCHAR(64) NULL,
    group_name VARCHAR(150) NULL,
    branch_id VARCHAR(64) NOT NULL,
    branch_name VARCHAR(150) NOT NULL,
    customer_id VARCHAR(64) NULL,
    customer_name VARCHAR(150) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Pending Verification'
        CHECK (status IN ('Pending Verification', 'Partially Verified', 'Cross-Verified', 'Correction Required')),
    checklist JSONB NOT NULL,
    remarks TEXT NOT NULL DEFAULT '',
    correction_reason TEXT NULL,
    verified_by VARCHAR(150) NULL,
    hr_employee_id VARCHAR(64) NULL,
    verification_date VARCHAR(32) NULL,
    verification_time VARCHAR(32) NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_hr_cv_loan_type ON hr_cross_verifications(loan_type);
CREATE INDEX IF NOT EXISTS idx_hr_cv_branch_id ON hr_cross_verifications(branch_id);
CREATE INDEX IF NOT EXISTS idx_hr_cv_status ON hr_cross_verifications(status);

CREATE TABLE IF NOT EXISTS hr_cross_verification_audit_logs (
    id VARCHAR(64) PRIMARY KEY,
    record_key VARCHAR(128) NOT NULL,
    loan_type VARCHAR(32) NOT NULL,
    record_id VARCHAR(64) NOT NULL,
    customer_name VARCHAR(150) NOT NULL,
    branch_id VARCHAR(64) NOT NULL,
    verified_by VARCHAR(150) NOT NULL,
    hr_employee_id VARCHAR(64) NOT NULL,
    verification_date VARCHAR(32) NOT NULL,
    verification_time VARCHAR(32) NOT NULL,
    timestamp_iso TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    previous_status VARCHAR(32) NOT NULL,
    current_status VARCHAR(32) NOT NULL,
    action VARCHAR(64) NOT NULL,
    remarks TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_hr_cv_audit_record ON hr_cross_verification_audit_logs(record_key);
CREATE INDEX IF NOT EXISTS idx_hr_cv_audit_time ON hr_cross_verification_audit_logs(timestamp_iso DESC);
