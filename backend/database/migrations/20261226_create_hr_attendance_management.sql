-- ==============================================================================
-- Golden Leaf Finance — Enterprise HR Employee Attendance Management Schema
-- Migration: 20261226_create_hr_attendance_management.sql
-- Preserves all existing staff_users, documents, and audit_logs records.
-- ==============================================================================

-- 1. Attendance Shifts Master
CREATE TABLE IF NOT EXISTS public.hr_attendance_shifts (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    code VARCHAR(32) NOT NULL UNIQUE,
    shift_type VARCHAR(32) NOT NULL DEFAULT 'REGULAR', -- REGULAR | ROTATIONAL | NIGHT | FLEXIBLE | SPLIT
    start_time VARCHAR(10) NOT NULL DEFAULT '09:30',   -- HH:mm in Asia/Kolkata
    end_time VARCHAR(10) NOT NULL DEFAULT '18:30',
    is_overnight BOOLEAN NOT NULL DEFAULT FALSE,
    grace_minutes INTEGER NOT NULL DEFAULT 15,
    break_minutes INTEGER NOT NULL DEFAULT 45,
    half_day_threshold_minutes INTEGER NOT NULL DEFAULT 240,
    full_day_threshold_minutes INTEGER NOT NULL DEFAULT 480,
    overtime_eligible BOOLEAN NOT NULL DEFAULT TRUE,
    overtime_threshold_minutes INTEGER NOT NULL DEFAULT 30,
    weekly_off_days JSONB NOT NULL DEFAULT '["SUN"]'::jsonb,
    branch_id VARCHAR(64) NULL,
    department VARCHAR(80) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_hr_att_shifts_branch ON public.hr_attendance_shifts (branch_id, department);

-- 2. Effective-Dated Employee Shift Assignments
CREATE TABLE IF NOT EXISTS public.hr_attendance_shift_assignments (
    id VARCHAR(64) PRIMARY KEY,
    employee_id VARCHAR(64) NOT NULL,
    shift_id VARCHAR(64) NOT NULL REFERENCES public.hr_attendance_shifts(id) ON DELETE RESTRICT,
    branch_id VARCHAR(64) NULL,
    department VARCHAR(80) NULL,
    effective_from DATE NOT NULL,
    effective_to DATE NULL,
    assigned_by VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_hr_att_assign_emp ON public.hr_attendance_shift_assignments (employee_id, effective_from DESC);

-- 3. Holiday Calendar
CREATE TABLE IF NOT EXISTS public.hr_attendance_holidays (
    id VARCHAR(64) PRIMARY KEY,
    holiday_date DATE NOT NULL,
    name VARCHAR(150) NOT NULL,
    branch_id VARCHAR(64) NULL, -- NULL means company-wide holiday
    holiday_type VARCHAR(32) NOT NULL DEFAULT 'PUBLIC', -- PUBLIC | COMPANY | OPTIONAL | REGIONAL
    created_by VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (holiday_date, name, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_hr_att_holidays_date ON public.hr_attendance_holidays (holiday_date);

-- 4. Attendance Policy Configuration
CREATE TABLE IF NOT EXISTS public.hr_attendance_policies (
    id VARCHAR(64) PRIMARY KEY,
    branch_id VARCHAR(64) NULL UNIQUE,
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    cutoff_minutes_after_shift_start INTEGER NOT NULL DEFAULT 60,
    grace_minutes INTEGER NOT NULL DEFAULT 15,
    mark_absent_after_cutoff BOOLEAN NOT NULL DEFAULT TRUE,
    allow_auto_late_deduction BOOLEAN NOT NULL DEFAULT FALSE,
    late_deduction_rule TEXT NULL,
    half_day_hours NUMERIC(4,2) NOT NULL DEFAULT 4.00,
    full_day_hours NUMERIC(4,2) NOT NULL DEFAULT 8.00,
    overtime_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.50,
    updated_by VARCHAR(64) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 5. Authoritative Daily Attendance Records
CREATE TABLE IF NOT EXISTS public.hr_attendance_records (
    id VARCHAR(80) PRIMARY KEY,
    employee_id VARCHAR(64) NOT NULL,
    employee_name VARCHAR(150) NOT NULL,
    department VARCHAR(80) NULL,
    designation VARCHAR(100) NULL,
    branch_id VARCHAR(64) NOT NULL,
    branch_name VARCHAR(150) NOT NULL,
    reporting_manager VARCHAR(150) NULL,
    shift_id VARCHAR(64) NULL REFERENCES public.hr_attendance_shifts(id) ON DELETE SET NULL,
    attendance_date DATE NOT NULL,
    expected_check_in VARCHAR(16) NULL,
    actual_check_in TIMESTAMP WITH TIME ZONE NULL,
    expected_check_out VARCHAR(16) NULL,
    actual_check_out TIMESTAMP WITH TIME ZONE NULL,
    break_minutes INTEGER NOT NULL DEFAULT 0,
    total_work_minutes INTEGER NOT NULL DEFAULT 0,
    late_minutes INTEGER NOT NULL DEFAULT 0,
    early_exit_minutes INTEGER NOT NULL DEFAULT 0,
    overtime_minutes INTEGER NOT NULL DEFAULT 0,
    primary_status VARCHAR(32) NOT NULL DEFAULT 'Not Yet Checked In',
    secondary_statuses JSONB NOT NULL DEFAULT '[]'::jsonb,
    attendance_source VARCHAR(32) NOT NULL DEFAULT 'WEB', -- WEB | MOBILE | BIOMETRIC | QR | HR_MANUAL | IMPORT | FIELD | WFH
    work_mode VARCHAR(24) NOT NULL DEFAULT 'OFFICE',     -- OFFICE | FIELD | WFH
    verification_status VARCHAR(24) NOT NULL DEFAULT 'UNVERIFIED', -- UNVERIFIED | VERIFIED | FLAGGED | REGULARIZED
    hr_remarks TEXT NULL,
    location_data JSONB NULL,
    device_info JSONB NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (employee_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_hr_att_rec_date_branch ON public.hr_attendance_records (attendance_date DESC, branch_id);
CREATE INDEX IF NOT EXISTS idx_hr_att_rec_emp_date ON public.hr_attendance_records (employee_id, attendance_date DESC);

-- 6. Multi-Session Work & Break Logs (supports split shifts, multiple punches & breaks)
CREATE TABLE IF NOT EXISTS public.hr_attendance_sessions (
    id VARCHAR(80) PRIMARY KEY,
    attendance_record_id VARCHAR(80) NOT NULL REFERENCES public.hr_attendance_records(id) ON DELETE CASCADE,
    employee_id VARCHAR(64) NOT NULL,
    attendance_date DATE NOT NULL,
    session_index INTEGER NOT NULL DEFAULT 1,
    check_in_at TIMESTAMP WITH TIME ZONE NOT NULL,
    check_out_at TIMESTAMP WITH TIME ZONE NULL,
    breaks JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_break_minutes INTEGER NOT NULL DEFAULT 0,
    work_minutes INTEGER NOT NULL DEFAULT 0,
    source VARCHAR(32) NOT NULL DEFAULT 'WEB',
    work_mode VARCHAR(24) NOT NULL DEFAULT 'OFFICE',
    location_data JSONB NULL,
    device_info JSONB NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_hr_att_sessions_rec ON public.hr_attendance_sessions (attendance_record_id, session_index);

-- 7. Attendance Correction Requests
CREATE TABLE IF NOT EXISTS public.hr_attendance_corrections (
    id VARCHAR(80) PRIMARY KEY,
    employee_id VARCHAR(64) NOT NULL,
    employee_name VARCHAR(150) NOT NULL,
    branch_id VARCHAR(64) NOT NULL,
    department VARCHAR(80) NULL,
    attendance_date DATE NOT NULL,
    correction_type VARCHAR(40) NOT NULL, -- MISSING_CHECK_IN | MISSING_CHECK_OUT | INCORRECT_TIME | INCORRECT_STATUS | DEVICE_CONNECTIVITY
    requested_check_in VARCHAR(40) NULL,
    requested_check_out VARCHAR(40) NULL,
    requested_status VARCHAR(32) NULL,
    original_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    reason TEXT NOT NULL,
    attachment_url TEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING', -- PENDING | APPROVED | REJECTED | INFO_REQUESTED
    requested_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_by VARCHAR(64) NULL,
    reviewed_at TIMESTAMP WITH TIME ZONE NULL,
    hr_remarks TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_hr_att_corr_status ON public.hr_attendance_corrections (status, attendance_date DESC);

-- 8. Overtime Requests & Policy Approval
CREATE TABLE IF NOT EXISTS public.hr_attendance_overtime_requests (
    id VARCHAR(80) PRIMARY KEY,
    employee_id VARCHAR(64) NOT NULL,
    employee_name VARCHAR(150) NOT NULL,
    branch_id VARCHAR(64) NOT NULL,
    department VARCHAR(80) NULL,
    attendance_date DATE NOT NULL,
    worked_minutes INTEGER NOT NULL DEFAULT 0,
    shift_minutes INTEGER NOT NULL DEFAULT 480,
    overtime_minutes INTEGER NOT NULL DEFAULT 0,
    approved_minutes INTEGER NOT NULL DEFAULT 0,
    policy_eligible BOOLEAN NOT NULL DEFAULT TRUE,
    reason TEXT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING', -- PENDING | APPROVED | REJECTED
    reviewed_by VARCHAR(64) NULL,
    reviewed_at TIMESTAMP WITH TIME ZONE NULL,
    hr_remarks TEXT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (employee_id, attendance_date)
);

-- 9. Monthly Payroll Attendance Summaries & Lock Periods
CREATE TABLE IF NOT EXISTS public.hr_payroll_attendance_summaries (
    id VARCHAR(80) PRIMARY KEY,
    period VARCHAR(7) NOT NULL, -- YYYY-MM
    employee_id VARCHAR(64) NOT NULL,
    employee_name VARCHAR(150) NOT NULL,
    branch_id VARCHAR(64) NOT NULL,
    scheduled_working_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    present_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    absent_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    paid_leave_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    unpaid_leave_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    half_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    approved_overtime_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
    payable_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    lop_days NUMERIC(5,2) NOT NULL DEFAULT 0,
    lock_status VARCHAR(24) NOT NULL DEFAULT 'DRAFT', -- DRAFT | REVIEWED | APPROVED | LOCKED
    reviewed_by VARCHAR(64) NULL,
    approved_by VARCHAR(64) NULL,
    locked_by VARCHAR(64) NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (period, employee_id)
);

-- 10. Event-Driven Deduplicated HR Attendance Notifications
CREATE TABLE IF NOT EXISTS public.hr_attendance_notifications (
    id VARCHAR(80) PRIMARY KEY,
    dedupe_key VARCHAR(160) NOT NULL UNIQUE,
    event_type VARCHAR(48) NOT NULL,
    employee_id VARCHAR(64) NULL,
    employee_name VARCHAR(150) NULL,
    branch_id VARCHAR(64) NULL,
    title VARCHAR(180) NOT NULL,
    message TEXT NOT NULL,
    target_path VARCHAR(160) NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'INFO', -- INFO | WARNING | CRITICAL
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Enable Row Level Security + Realtime for Attendance Tables
ALTER TABLE public.hr_attendance_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance_shift_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance_overtime_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_payroll_attendance_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance_notifications ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'hr_attendance_shifts',
        'hr_attendance_shift_assignments',
        'hr_attendance_holidays',
        'hr_attendance_policies',
        'hr_attendance_records',
        'hr_attendance_sessions',
        'hr_attendance_corrections',
        'hr_attendance_overtime_requests',
        'hr_payroll_attendance_summaries',
        'hr_attendance_notifications'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS "Service access to %I" ON public.%I;', tbl, tbl);
        EXECUTE format('CREATE POLICY "Service access to %I" ON public.%I FOR ALL USING (true) WITH CHECK (true);', tbl, tbl);
        IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
            BEGIN
                EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
            EXCEPTION WHEN duplicate_object THEN NULL;
            END;
        END IF;
    END LOOP;
END$$;
