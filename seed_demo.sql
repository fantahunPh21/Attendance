-- Demo seed data for testing the API and payroll pipeline.
USE attendance_db;

INSERT INTO departments (name) VALUES
  ('Engineering'), ('Finance'), ('HR'), ('Operations')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO employees (zk_uid, zk_userid, name, card_no, employee_no, department_id, employment_date, pay_type, hourly_rate, salary)
VALUES
  (1,   '1001', 'Alice Johnson', 'A1001',   'EMP001', 1, '2022-03-01', 'salary', NULL, 150000.00),
  (2,   '1002', 'Bob Smith',     'A1002',   'EMP002', 2, '2021-07-15', 'hourly', 450.00, NULL),
  (3,   '1003', 'Carol White',   'A1003',   'EMP003', 3, '2020-01-10', 'salary', NULL, 120000.00),
  (4,   '1004', 'David Brown',   'A1004',   'EMP004', 4, '2023-05-20', 'hourly', 380.00, NULL),
  (5,   '1005', 'Eve Green',     'A1005',   'EMP005', 1, '2024-02-01', 'salary', NULL, 90000.00)
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO shifts (id, name, start_time, end_time, break_start, break_end, grace_period, overtime_grace)
VALUES (1, 'Default 9-5', '09:00:00', '17:00:00', NULL, NULL, 5, 5)
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- Attendance punches (last week, for the demo date range)
INSERT INTO attendance_logs (zk_uid, employee_id, punch_time, status, verify_mode)
VALUES
  (1, 1, '2026-09-01 08:58:00', 0, 15),
  (1, 1, '2026-09-01 17:02:00', 1, 15),
  (2, 2, '2026-09-01 09:12:00', 0, 1),
  (2, 2, '2026-09-01 17:30:00', 1, 1),
  (3, 3, '2026-09-01 08:55:00', 0, 15),
  (3, 3, '2026-09-01 16:50:00', 1, 15),
  (4, 4, '2026-09-01 09:00:00', 0, 1),
  (4, 4, '2026-09-01 17:10:00', 1, 1),
  (5, 5, '2026-09-02 09:05:00', 0, 15),
  (5, 5, '2026-09-02 18:00:00', 1, 15)
ON DUPLICATE KEY UPDATE employee_id = VALUES(employee_id);

-- Mark this week's weekdays
INSERT INTO calendar_days (day, is_workday, is_holiday)
SELECT d, 1, 0 FROM (
  SELECT '2026-09-01' AS d UNION SELECT '2026-09-02' UNION SELECT '2026-09-03'
  UNION SELECT '2026-09-04' UNION SELECT '2026-09-07' UNION SELECT '2026-09-08'
) t ON DUPLICATE KEY UPDATE is_workday = 1;

-- One approved leave
INSERT INTO leave_requests (employee_id, date_from, date_to, type, hours, status)
VALUES (5, '2026-09-01', '2026-09-01', 'annual', 8, 'approved');