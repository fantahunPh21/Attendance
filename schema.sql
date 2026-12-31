-- Run this once to set up the database:
--   mysql -u root -p < schema.sql

CREATE DATABASE IF NOT EXISTS attendance_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE attendance_db;

-- ============================================================================
-- Core: employees & raw attendance (pulled straight from the ZKTeco device)
-- ============================================================================

CREATE TABLE IF NOT EXISTS departments (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB;

-- Mirrors the users enrolled on the ZKTeco device.
-- zk_uid is the device's internal numeric user id (what attendance logs reference).
CREATE TABLE IF NOT EXISTS employees (
    id                INT AUTO_INCREMENT PRIMARY KEY,
    zk_uid            INT NOT NULL,
    zk_userid         VARCHAR(20) DEFAULT NULL,   -- device "User ID" / badge number, if set
    name              VARCHAR(100) NOT NULL,
    card_no           VARCHAR(50) DEFAULT NULL,
    role              TINYINT DEFAULT 0,          -- 0 = normal user, 14 = admin (device convention)
    employee_no       VARCHAR(20) DEFAULT NULL,   -- your HR employee number (may differ from zk_userid)
    department_id     INT DEFAULT NULL,           -- -> departments.id
    employment_date   DATE DEFAULT NULL,
    pay_type          ENUM('hourly','salary') DEFAULT 'salary',
    hourly_rate       DECIMAL(10,2) DEFAULT NULL, -- used when pay_type = 'hourly'
    salary            DECIMAL(12,2) DEFAULT NULL, -- monthly gross, used when pay_type = 'salary'
    active            TINYINT(1) DEFAULT 1,
    created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_zk_uid (zk_uid),
    UNIQUE KEY uniq_zk_userid (zk_userid),
    KEY idx_department (department_id),
    CONSTRAINT fk_employee_department
        FOREIGN KEY (department_id) REFERENCES departments(id)
        ON DELETE SET NULL
) ENGINE=InnoDB;

-- Raw clock in/out punches pulled from the device.
CREATE TABLE IF NOT EXISTS attendance_logs (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    zk_uid       INT NOT NULL,
    employee_id  INT DEFAULT NULL,
    punch_time   DATETIME NOT NULL,
    status       TINYINT DEFAULT NULL,      -- 0 = check-in, 1 = check-out, 4 = break-in, 5 = break-out (device convention)
    verify_mode  TINYINT DEFAULT NULL,      -- 1=fingerprint, 2=card, 15=face, etc.
    synced_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_punch (zk_uid, punch_time),
    KEY idx_employee_time (employee_id, punch_time),
    KEY idx_time (punch_time),
    CONSTRAINT fk_attendance_employee
        FOREIGN KEY (employee_id) REFERENCES employees(id)
        ON DELETE SET NULL
) ENGINE=InnoDB;

-- ============================================================================
-- Payroll / HR support tables
-- ============================================================================

-- Shifts define scheduled working hours per employee.
CREATE TABLE IF NOT EXISTS shifts (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    name           VARCHAR(100) NOT NULL,
    start_time     TIME NOT NULL,             -- scheduled check-in
    end_time       TIME NOT NULL,             -- scheduled check-out
    break_start    TIME DEFAULT NULL,         -- optional paid/unpaid break window
    break_end      TIME DEFAULT NULL,
    grace_period   SMALLINT DEFAULT 0,        -- minutes past start_time still "on time"
    overtime_grace SMALLINT DEFAULT 0,        -- minutes after end_time NOT counted as OT
    active         TINYINT(1) DEFAULT 1
) ENGINE=InnoDB;

-- Default shift for employees who do not have an explicit assignment.
CREATE TABLE IF NOT EXISTS employee_shifts (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    shift_id    INT NOT NULL,
    start_date  DATE NOT NULL,               -- effective from
    end_date    DATE DEFAULT NULL,           -- NULL = still current
    UNIQUE KEY uniq_emp_shift (employee_id, start_date),
    CONSTRAINT fk_es_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
    CONSTRAINT fk_es_shift    FOREIGN KEY (shift_id)    REFERENCES shifts(id)    ON DELETE CASCADE
) ENGINE=InnoDB;

-- Work days / non-working days, so weekends & holidays are excluded from pay.
CREATE TABLE IF NOT EXISTS calendar_days (
    day          DATE PRIMARY KEY,
    is_workday   TINYINT(1) NOT NULL DEFAULT 1,
    is_holiday   TINYINT(1) NOT NULL DEFAULT 0,
    name         VARCHAR(100) DEFAULT NULL    -- e.g. "Good Friday"
) ENGINE=InnoDB;

-- Leave taken by employees (approved leave is not charged as absence).
CREATE TABLE IF NOT EXISTS leave_requests (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    date_from   DATE NOT NULL,
    date_to     DATE NOT NULL,
    type        VARCHAR(50) DEFAULT 'annual', -- annual, sick, unpaid, etc.
    hours       DECIMAL(6,2) DEFAULT NULL,    -- NULL = full days
    status      ENUM('pending','approved','rejected') DEFAULT 'pending',
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_employee (employee_id),
    CONSTRAINT fk_leave_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ============================================================================
-- Computed attendance & payroll (produced by process_daily_attendance.php)
-- ============================================================================

-- One row per employee per day after processing their raw punches.
-- THIS is what payroll reads.
CREATE TABLE IF NOT EXISTS daily_attendance (
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    employee_id      INT NOT NULL,
    work_date        DATE NOT NULL,
    shift_id         INT DEFAULT NULL,
    check_in         DATETIME DEFAULT NULL,
    check_out        DATETIME DEFAULT NULL,
    is_workday       TINYINT(1) DEFAULT 1,
    is_holiday       TINYINT(1) DEFAULT 0,
    status           ENUM('present','absent','late','leave','holiday','weekend') DEFAULT 'present',
    late_minutes     INT DEFAULT 0,
    early_leave_minutes INT DEFAULT 0,
    worked_minutes   INT DEFAULT 0,           -- scheduled-time minutes actually worked
    overtime_minutes INT DEFAULT 0,           -- OT beyond scheduled end_time
    absent_days      DECIMAL(4,1) DEFAULT 0,  -- for leave/pay deductions
    processed_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_emp_day (employee_id, work_date),
    KEY idx_date (work_date),
    CONSTRAINT fk_da_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Payroll run output: one line per employee per pay period.
CREATE TABLE IF NOT EXISTS payroll_runs (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    period_start  DATE NOT NULL,
    period_end    DATE NOT NULL,
    description   VARCHAR(200) DEFAULT NULL,
    status        ENUM('draft','approved') DEFAULT 'draft',
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Tracks where each device's sync left off, so re-runs skip already-imported
-- punches (the device returns its full log every time).
CREATE TABLE IF NOT EXISTS sync_state (
    id                 INT AUTO_INCREMENT PRIMARY KEY,
    device_ip          VARCHAR(45) NOT NULL,
    key_name           VARCHAR(50) NOT NULL,
    last_punch_time    DATETIME DEFAULT NULL,
    updated_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_device_key (device_ip, key_name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payroll_lines (
    id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
    run_id              INT NOT NULL,
    employee_id         INT NOT NULL,
    regular_hours       DECIMAL(8,2) DEFAULT 0,
    overtime_hours      DECIMAL(8,2) DEFAULT 0,
    late_minutes_total  INT DEFAULT 0,
    absent_days_total   DECIMAL(6,1) DEFAULT 0,
    leave_days          DECIMAL(6,1) DEFAULT 0,
    gross_pay           DECIMAL(12,2) DEFAULT 0,
    deductions          DECIMAL(12,2) DEFAULT 0,
    net_pay             DECIMAL(12,2) DEFAULT 0,
    UNIQUE KEY uniq_run_employee (run_id, employee_id),
    CONSTRAINT fk_pl_run      FOREIGN KEY (run_id)      REFERENCES payroll_runs(id)     ON DELETE CASCADE,
    CONSTRAINT fk_pl_employee FOREIGN KEY (employee_id) REFERENCES employees(id)        ON DELETE CASCADE
) ENGINE=InnoDB;

-- ============================================================================
-- App users (login for the web frontend) & attendance corrections
-- ============================================================================

CREATE TABLE IF NOT EXISTS admin_users (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    username        VARCHAR(50) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    name            VARCHAR(100) DEFAULT NULL,
    role            ENUM('admin','hr','user') DEFAULT 'user',
    status          ENUM('pending','active','disabled') NOT NULL DEFAULT 'active',
    employee_id     INT DEFAULT NULL,
    last_login_at   DATETIME DEFAULT NULL,
    token           VARCHAR(64) DEFAULT NULL,
    token_expires_at DATETIME DEFAULT NULL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_token (token),
    KEY idx_status (status),
    CONSTRAINT fk_admin_user_employee
        FOREIGN KEY (employee_id) REFERENCES employees(id)
        ON DELETE SET NULL
) ENGINE=InnoDB;

-- Manual overrides for attendance. process_daily_attendance.php picks these up
-- and replaces the automatically-computed check-in/check-out for that day.
CREATE TABLE IF NOT EXISTS attendance_corrections (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    work_date   DATE NOT NULL,
    check_in    DATETIME DEFAULT NULL,
    check_out   DATETIME DEFAULT NULL,
    note        VARCHAR(255) DEFAULT NULL,
    created_by  INT DEFAULT NULL,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_emp_day (employee_id, work_date),
    CONSTRAINT fk_corr_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Registered biometric terminals and BioTime servers (multi-machine support).
CREATE TABLE IF NOT EXISTS devices (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    name           VARCHAR(100) NOT NULL,
    source_type    ENUM('device','biotime') NOT NULL DEFAULT 'device',
    host           VARCHAR(255) NOT NULL,
    port           INT NOT NULL DEFAULT 4370,
    timeout        INT NOT NULL DEFAULT 30,
    username       VARCHAR(100) DEFAULT NULL,
    password       VARCHAR(255) DEFAULT NULL,
    location       VARCHAR(150) DEFAULT NULL,
    active         TINYINT(1) NOT NULL DEFAULT 1,
    last_synced_at DATETIME DEFAULT NULL,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
