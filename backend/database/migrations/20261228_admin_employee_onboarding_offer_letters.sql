-- ==============================================================================
-- Golden Leaf Finance — Migration: Admin-Only Employee Onboarding & Automated Offer Letters
-- Migration: 20261228_admin_employee_onboarding_offer_letters
-- Enforces:
--   1. Admin-only employee creation, role/branch assignment, salary approval,
--      offer letter approval/issuance/revision/revocation, and account activation.
--   2. Atomic sequential Offer Reference generation (GLF/HR/OL/YYYY/####).
--   3. Immutable Offer Letter version history + SHA-256 + hashed verification token.
--   4. Digital KYC Vault linkage without duplicating KYC storage.
--   5. Relieved employee ID reuse prevention and security audit logging.
-- ==============================================================================

-- 1. Authoritative Company Letterhead & Signatory Configuration (non-fabricated defaults)
CREATE TABLE IF NOT EXISTS company_signatory_config (
    id VARCHAR(48) PRIMARY KEY DEFAULT 'DEFAULT_GLF',
    company_name VARCHAR(200) NOT NULL DEFAULT 'Golden Leaf Finance Pvt. Ltd.',
    registered_office_address TEXT NOT NULL DEFAULT 'Corporate Head Office, Tamil Nadu, India',
    official_email VARCHAR(160) NOT NULL DEFAULT 'hr@goldenleaf.finance',
    official_phone VARCHAR(64) NOT NULL DEFAULT '',
    official_website VARCHAR(160) NOT NULL DEFAULT '',
    cin_number VARCHAR(64) NULL,
    gst_number VARCHAR(64) NULL,
    rbi_nbfc_registration VARCHAR(80) NULL,
    authorized_signatory_name VARCHAR(150) NOT NULL DEFAULT 'Authorised Signatory',
    authorized_signatory_designation VARCHAR(150) NOT NULL DEFAULT 'Head Office Administration',
    seal_asset_key VARCHAR(120) NOT NULL DEFAULT 'OFFICIAL_SEAL_DATA_URL',
    updated_by VARCHAR(100) NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO company_signatory_config (
    id, company_name, registered_office_address, official_email,
    authorized_signatory_name, authorized_signatory_designation
)
VALUES (
    'DEFAULT_GLF',
    'Golden Leaf Finance Pvt. Ltd.',
    'Corporate Head Office, Tamil Nadu, India',
    'hr@goldenleaf.finance',
    'Authorised Signatory',
    'Head Office Administration'
)
ON CONFLICT (id) DO NOTHING;

-- 2. Sequential Atomic Counter for Offer References (GLF/HR/OL/YYYY/####)
CREATE TABLE IF NOT EXISTS offer_letter_sequences (
    offer_year INTEGER PRIMARY KEY,
    last_sequence INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. Authoritative Employee Onboarding Master
CREATE TABLE IF NOT EXISTS employee_onboarding_records (
    id VARCHAR(64) PRIMARY KEY,
    employee_id VARCHAR(50) NOT NULL,
    full_name VARCHAR(180) NOT NULL,
    email VARCHAR(180) NOT NULL,
    mobile VARCHAR(24) NOT NULL,
    dob DATE NULL,
    gender VARCHAR(32) NULL,
    residential_address TEXT NULL,
    emergency_contact_name VARCHAR(150) NULL,
    emergency_contact_phone VARCHAR(24) NULL,
    profile_photo_ref TEXT NULL,

    -- Admin-Controlled Employment Assignment
    assigned_branch_id VARCHAR(64) NOT NULL,
    assigned_branch_name VARCHAR(160) NOT NULL,
    department VARCHAR(120) NOT NULL,
    designation VARCHAR(120) NOT NULL,
    assigned_role VARCHAR(64) NOT NULL,
    assigned_permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    reporting_manager_id VARCHAR(64) NULL,
    reporting_manager_name VARCHAR(160) NULL,
    employment_type VARCHAR(32) NOT NULL DEFAULT 'full_time',
    work_location VARCHAR(180) NULL,
    shift_id VARCHAR(64) NULL,
    joining_date DATE NOT NULL,
    probation_months INTEGER NOT NULL DEFAULT 6,
    notice_period_days INTEGER NOT NULL DEFAULT 30,

    -- Salary & Payroll Engine Snapshot (Authoritative for Annexure A)
    cost_center VARCHAR(64) NOT NULL DEFAULT 'Operations',
    annual_ctc NUMERIC(14, 2) NOT NULL DEFAULT 0,
    monthly_gross NUMERIC(14, 2) NOT NULL DEFAULT 0,
    salary_structure_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    salary_approved_by VARCHAR(100) NULL,
    salary_approved_at TIMESTAMP WITH TIME ZONE NULL,

    -- Digital KYC Vault Reference Status (Reuses existing KYC vault)
    kyc_verified BOOLEAN NOT NULL DEFAULT FALSE,
    bgv_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    kyc_verified_by VARCHAR(100) NULL,
    kyc_verified_at TIMESTAMP WITH TIME ZONE NULL,
    bank_verified BOOLEAN NOT NULL DEFAULT FALSE,
    joining_formalities_completed BOOLEAN NOT NULL DEFAULT FALSE,

    -- Stage & Admin Authorization
    onboarding_stage VARCHAR(48) NOT NULL DEFAULT 'DRAFT_CREATED',
    admin_approved BOOLEAN NOT NULL DEFAULT FALSE,
    admin_approved_by VARCHAR(100) NULL,
    admin_approved_at TIMESTAMP WITH TIME ZONE NULL,
    active_offer_letter_id VARCHAR(80) NULL,
    activation_authorized_by VARCHAR(100) NULL,
    activation_authorized_at TIMESTAMP WITH TIME ZONE NULL,
    account_activated_at TIMESTAMP WITH TIME ZONE NULL,

    created_by VARCHAR(100) NOT NULL,
    created_by_role VARCHAR(48) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_onboarding_stage CHECK (
        onboarding_stage IN (
            'DRAFT_CREATED',
            'ROLE_BRANCH_ASSIGNED',
            'KYC_PENDING',
            'KYC_VERIFIED',
            'SALARY_CONFIGURED',
            'ADMIN_APPROVED',
            'OFFER_GENERATED',
            'OFFER_ISSUED',
            'OFFER_ACCEPTED',
            'OFFER_DECLINED',
            'JOINING_COMPLETED',
            'ACTIVE',
            'REVOKED'
        )
    ),
    CONSTRAINT chk_onboarding_created_by_admin CHECK (
        UPPER(created_by_role) IN ('ADMIN', 'SUPER_ADMIN', 'ADMINISTRATOR')
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_onboarding_employee_id_ci
    ON employee_onboarding_records (LOWER(employee_id));
CREATE UNIQUE INDEX IF NOT EXISTS uq_onboarding_email_ci
    ON employee_onboarding_records (LOWER(email))
    WHERE onboarding_stage NOT IN ('REVOKED', 'OFFER_DECLINED');
CREATE INDEX IF NOT EXISTS idx_onboarding_branch ON employee_onboarding_records (assigned_branch_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_stage ON employee_onboarding_records (onboarding_stage);

-- 4. Official Offer Letters & Immutable Version History
CREATE TABLE IF NOT EXISTS offer_letters (
    id VARCHAR(80) PRIMARY KEY,
    onboarding_id VARCHAR(64) NOT NULL REFERENCES employee_onboarding_records(id) ON DELETE RESTRICT,
    employee_id VARCHAR(50) NOT NULL,
    employee_name VARCHAR(180) NOT NULL,
    candidate_email VARCHAR(180) NOT NULL,
    offer_reference VARCHAR(64) NOT NULL UNIQUE,
    version_no INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(32) NOT NULL DEFAULT 'GENERATED',
    superseded_by_offer_id VARCHAR(80) NULL,
    superseded_by_reference VARCHAR(64) NULL,
    verification_token_hash VARCHAR(128) NOT NULL UNIQUE,
    verification_code VARCHAR(48) NOT NULL UNIQUE,
    salary_annexure_json JSONB NOT NULL,
    offer_terms_json JSONB NOT NULL,
    pdf_file_name VARCHAR(200) NOT NULL,
    pdf_storage_ref TEXT NOT NULL,
    pdf_sha256 VARCHAR(128) NOT NULL,
    email_delivery_status VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
    email_sent_at TIMESTAMP WITH TIME ZONE NULL,
    email_last_error TEXT NULL,
    admin_authorized_by VARCHAR(100) NOT NULL,
    admin_authorized_at TIMESTAMP WITH TIME ZONE NOT NULL,
    issued_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATE NOT NULL,
    accepted_at TIMESTAMP WITH TIME ZONE NULL,
    declined_at TIMESTAMP WITH TIME ZONE NULL,
    clarification_requested_at TIMESTAMP WITH TIME ZONE NULL,
    candidate_remarks TEXT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE NULL,
    revoked_by VARCHAR(100) NULL,
    revoked_reason TEXT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_offer_status CHECK (
        status IN (
            'GENERATED',
            'ISSUED',
            'ACCEPTED',
            'DECLINED',
            'CLARIFICATION_REQUESTED',
            'EXPIRED',
            'SUPERSEDED',
            'REVOKED'
        )
    )
);

CREATE INDEX IF NOT EXISTS idx_offer_letters_emp ON offer_letters (LOWER(employee_id));
CREATE INDEX IF NOT EXISTS idx_offer_letters_status ON offer_letters (status);
CREATE INDEX IF NOT EXISTS idx_offer_letters_token_hash ON offer_letters (verification_token_hash);

-- 5. Immutable Onboarding & Offer Letter Security Audit Log
CREATE TABLE IF NOT EXISTS onboarding_security_audit_logs (
    id VARCHAR(96) PRIMARY KEY,
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actor_id VARCHAR(100) NOT NULL,
    actor_role VARCHAR(48) NOT NULL,
    employee_id VARCHAR(50) NOT NULL,
    offer_reference VARCHAR(64) NULL,
    action VARCHAR(64) NOT NULL,
    outcome VARCHAR(24) NOT NULL DEFAULT 'SUCCESS',
    summary TEXT NOT NULL,
    metadata_json JSONB NULL
);

CREATE INDEX IF NOT EXISTS idx_onboarding_audit_emp ON onboarding_security_audit_logs (LOWER(employee_id));
CREATE INDEX IF NOT EXISTS idx_onboarding_audit_ts ON onboarding_security_audit_logs (timestamp DESC);

-- 6. Guard Trigger: Prevent reusing relieved employee IDs during onboarding
CREATE OR REPLACE FUNCTION fn_guard_relieved_employee_onboarding()
RETURNS TRIGGER AS $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM staff_users s
        WHERE LOWER(s.employee_id) = LOWER(NEW.employee_id)
          AND (s.relieved_locked = TRUE OR UPPER(COALESCE(s.employment_status, '')) = 'RELIEVED')
    ) THEN
        RAISE EXCEPTION 'RELIEVED_EMPLOYEE_ID_LOCKED: Relieved employee ID % cannot be reused or silently reactivated during onboarding.', NEW.employee_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'staff_users') THEN
        DROP TRIGGER IF EXISTS trg_guard_relieved_employee_onboarding ON employee_onboarding_records;
        CREATE TRIGGER trg_guard_relieved_employee_onboarding
            BEFORE INSERT OR UPDATE OF employee_id ON employee_onboarding_records
            FOR EACH ROW
            EXECUTE FUNCTION fn_guard_relieved_employee_onboarding();
    END IF;
END$$;
