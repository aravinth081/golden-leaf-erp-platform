-- ==============================================================================
-- Golden Leaf Finance — Migration: Employee Offboarding & Account Revocation Security
-- Migration: 20261227_employee_offboarding_security
-- Enforces: Account/Employment status separation, Token Versioning for immediate
-- JWT revocation, Refresh/Session blacklisting, Rehire-only unlock guard, and Audit Log.
-- ==============================================================================

-- 1. Extend staff_users with authoritative account & relieving security columns
ALTER TABLE IF EXISTS staff_users
    ADD COLUMN IF NOT EXISTS account_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN IF NOT EXISTS employment_status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS relieved_at TIMESTAMP WITH TIME ZONE NULL,
    ADD COLUMN IF NOT EXISTS relieving_ref VARCHAR(80) NULL,
    ADD COLUMN IF NOT EXISTS relieved_locked BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS disabled_reason VARCHAR(255) NULL,
    ADD COLUMN IF NOT EXISTS last_deactivated_by VARCHAR(100) NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_staff_account_status'
    ) THEN
        ALTER TABLE staff_users
            ADD CONSTRAINT chk_staff_account_status
            CHECK (account_status IN ('ACTIVE', 'DISABLED', 'RELIEVED'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_staff_employment_status'
    ) THEN
        ALTER TABLE staff_users
            ADD CONSTRAINT chk_staff_employment_status
            CHECK (employment_status IN ('ACTIVE', 'NOTICE_PERIOD', 'SCHEDULED_RELIEVING', 'RELIEVED'));
    END IF;
END$$;

-- 2. Server-Side Session & Refresh Token Revocation Registry
CREATE TABLE IF NOT EXISTS user_sessions_revoked (
    id VARCHAR(96) PRIMARY KEY,
    employee_id VARCHAR(50) NOT NULL,
    staff_uid VARCHAR(64) NULL,
    session_id VARCHAR(128) NULL,
    revoked_token_version INTEGER NOT NULL DEFAULT 1,
    device_type VARCHAR(48) NOT NULL DEFAULT 'ALL',
    revoked_reason VARCHAR(128) NOT NULL DEFAULT 'EMPLOYEE_RELIEVED',
    revoked_by VARCHAR(100) NOT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_revoked_sessions_emp ON user_sessions_revoked (LOWER(employee_id));
CREATE INDEX IF NOT EXISTS idx_revoked_sessions_uid ON user_sessions_revoked (staff_uid);

-- 3. Immutable Security Audit Trail for Account Deactivation & Remediation
CREATE TABLE IF NOT EXISTS account_deactivation_audit_logs (
    id VARCHAR(96) PRIMARY KEY,
    employee_id VARCHAR(50) NOT NULL,
    employee_name VARCHAR(150) NOT NULL,
    resignation_reference VARCHAR(80) NOT NULL,
    relieving_ref VARCHAR(80) NULL,
    effective_relieving_date VARCHAR(32) NOT NULL,
    deactivated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    authorized_hr_user_id VARCHAR(100) NOT NULL,
    previous_account_status VARCHAR(32) NOT NULL,
    new_account_status VARCHAR(32) NOT NULL,
    revoked_sessions_count INTEGER NOT NULL DEFAULT 0,
    revoked_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
    branch_access_revoked BOOLEAN NOT NULL DEFAULT TRUE,
    operation_result VARCHAR(32) NOT NULL DEFAULT 'SUCCESS',
    errors_and_retries JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_deact_audit_emp ON account_deactivation_audit_logs (LOWER(employee_id));
CREATE INDEX IF NOT EXISTS idx_deact_audit_ref ON account_deactivation_audit_logs (resignation_reference);

-- 4. Guard Trigger: Prevent silent reactivation of a RELIEVED locked employee
CREATE OR REPLACE FUNCTION prevent_silent_relieved_reactivation()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.relieved_locked = TRUE AND NEW.relieved_locked = TRUE THEN
        IF NEW.status = 'active' OR NEW.account_status = 'ACTIVE' OR NEW.employment_status <> 'RELIEVED' THEN
            RAISE EXCEPTION 'RELIEVED_ACCOUNT_LOCKED: Relieved employee (%) cannot be reactivated without an authorized rehire workflow.', OLD.employee_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_relieved_reactivation ON staff_users;
CREATE TRIGGER trg_prevent_relieved_reactivation
    BEFORE UPDATE ON staff_users
    FOR EACH ROW
    EXECUTE FUNCTION prevent_silent_relieved_reactivation();

-- 5. Immediate Data Remediation: Ensure any already-relieved staff_users row is locked & disabled
UPDATE staff_users
SET status = 'inactive',
    account_status = 'DISABLED',
    employment_status = 'RELIEVED',
    relieved_locked = TRUE,
    token_version = GREATEST(COALESCE(token_version, 1) + 1, 2),
    relieved_at = COALESCE(relieved_at, CURRENT_TIMESTAMP),
    disabled_reason = COALESCE(disabled_reason, 'Security audit remediation: Employee status already RELIEVED')
WHERE (UPPER(employment_status) = 'RELIEVED' OR UPPER(account_status) = 'RELIEVED')
  AND (status = 'active' OR account_status = 'ACTIVE' OR relieved_locked = FALSE);
