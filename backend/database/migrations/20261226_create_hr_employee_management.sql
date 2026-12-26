-- ==============================================================================
-- Golden Leaf Finance — Centralized Employee Management Schema
-- Migration: 20261226_create_hr_employee_management.sql
-- Consolidates Employee Master Extensions, Private Document Vault, Performance,
-- 17-Step Exit & Offboarding Lifecycle, and Immutable Lifecycle Audit Logs.
-- Preserves all existing staff_users, hr_attendance_*, and documents records.
-- ==============================================================================

-- 1. Extended Authoritative Employee Lifecycle Profile
CREATE TABLE IF NOT EXISTS public.hr_employee_profiles (
    employee_id VARCHAR(64) PRIMARY KEY,
    staff_profile_id VARCHAR(64) NULL,
    full_name VARCHAR(150) NOT NULL,
    branch_id VARCHAR(64) NULL,
    branch_name VARCHAR(150) NULL,
    department VARCHAR(80) NOT NULL DEFAULT 'Operations',
    designation VARCHAR(120) NOT NULL DEFAULT 'Staff',
    reporting_manager VARCHAR(150) NULL,
    joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
    employment_type VARCHAR(32) NOT NULL DEFAULT 'full_time',
    probation_months INTEGER NOT NULL DEFAULT 6,
    confirmation_date DATE NULL,
    employment_status VARCHAR(32) NOT NULL DEFAULT 'active', -- active | inactive | probation | notice_period | pending_activation | relieved
    dob DATE NULL,
    gender VARCHAR(32) NULL,
    address TEXT NULL,
    emergency_contact_name VARCHAR(150) NULL,
    emergency_contact_phone VARCHAR(32) NULL,
    blood_group VARCHAR(16) NULL,
    kyc_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    onboarding_progress JSONB NOT NULL DEFAULT '{}'::jsonb,
    transfer_history JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_by VARCHAR(64) NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_hr_emp_profiles_branch_status
    ON public.hr_employee_profiles (branch_id, employment_status);

-- 2. Private Employee Documents Repository (Never Exposed via Public URLs)
CREATE TABLE IF NOT EXISTS public.hr_employee_documents (
    id VARCHAR(80) PRIMARY KEY,
    employee_id VARCHAR(64) NOT NULL,
    employee_name VARCHAR(150) NOT NULL,
    branch_id VARCHAR(64) NULL,
    category VARCHAR(64) NOT NULL,
    title VARCHAR(180) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    file_size_bytes BIGINT NOT NULL DEFAULT 0,
    private_ref TEXT NOT NULL,
    expiry_date DATE NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending', -- pending | verified | rejected | correction_requested
    remarks TEXT NULL,
    uploaded_by VARCHAR(150) NOT NULL,
    uploaded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    verified_by VARCHAR(150) NULL,
    verified_at TIMESTAMP WITH TIME ZONE NULL,
    history JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_hr_emp_docs_emp_status
    ON public.hr_employee_documents (employee_id, status);

-- 3. Recorded Employee Performance, Goals, Reviews, Training, Promotions & Recognition
CREATE TABLE IF NOT EXISTS public.hr_employee_performance (
    id VARCHAR(80) PRIMARY KEY,
    record_kind VARCHAR(32) NOT NULL, -- GOAL | REVIEW | TRAINING | PROMOTION | RECOGNITION
    employee_id VARCHAR(64) NOT NULL,
    employee_name VARCHAR(150) NOT NULL,
    branch_id VARCHAR(64) NULL,
    payload JSONB NOT NULL,
    recorded_by VARCHAR(150) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_hr_emp_perf_emp_kind
    ON public.hr_employee_performance (employee_id, record_kind);

-- 4. 17-Step Employee Exit & Offboarding Workflows
CREATE TABLE IF NOT EXISTS public.hr_exit_workflows (
    id VARCHAR(80) PRIMARY KEY,
    employee_id VARCHAR(64) NOT NULL,
    employee_name VARCHAR(150) NOT NULL,
    branch_id VARCHAR(64) NOT NULL,
    branch_name VARCHAR(150) NOT NULL,
    department VARCHAR(80) NOT NULL,
    designation VARCHAR(120) NOT NULL,
    role VARCHAR(64) NOT NULL,
    exit_type VARCHAR(48) NOT NULL, -- Resignation | Retirement | Contract Completion | Termination | Other Authorized Exit
    reason TEXT NOT NULL,
    requested_date DATE NOT NULL,
    notice_period_days INTEGER NOT NULL DEFAULT 30,
    approved_last_working_date DATE NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Exit Requested',
    manager_approved BOOLEAN NOT NULL DEFAULT FALSE,
    handover_completed BOOLEAN NOT NULL DEFAULT FALSE,
    assets JSONB NOT NULL DEFAULT '[]'::jsonb,
    department_clearances JSONB NOT NULL DEFAULT '{}'::jsonb,
    pending_leave_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
    fnf_settlement_id VARCHAR(80) NULL,
    finance_approved BOOLEAN NOT NULL DEFAULT FALSE,
    exit_interview_notes TEXT NULL,
    relieving_letter_ref VARCHAR(120) NULL,
    experience_cert_ref VARCHAR(120) NULL,
    account_deactivated BOOLEAN NOT NULL DEFAULT FALSE,
    account_deactivated_at TIMESTAMP WITH TIME ZONE NULL,
    account_deactivated_by VARCHAR(150) NULL,
    steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    linked_resignation_id VARCHAR(80) NULL,
    created_by VARCHAR(150) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_hr_exit_emp_status
    ON public.hr_exit_workflows (employee_id, status, branch_id);

-- 5. Immutable Employee Lifecycle Audit Log
CREATE TABLE IF NOT EXISTS public.hr_employee_lifecycle_audit (
    id VARCHAR(80) PRIMARY KEY,
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actor_id VARCHAR(64) NOT NULL,
    actor_name VARCHAR(150) NOT NULL,
    actor_role VARCHAR(64) NOT NULL,
    employee_id VARCHAR(64) NOT NULL,
    module VARCHAR(32) NOT NULL,
    action VARCHAR(80) NOT NULL,
    summary TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hr_emp_audit_emp_time
    ON public.hr_employee_lifecycle_audit (employee_id, timestamp DESC);
