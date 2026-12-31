import { toISODate } from './format';
function isoOffset(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return toISODate(d);
}

export function createDemoStore() {
  const departments = [
    { id: 1, name: 'Production', employee_count: 4 },
    { id: 2, name: 'Operations', employee_count: 3 },
    { id: 3, name: 'Engineering', employee_count: 2 },
    { id: 4, name: 'Finance & HR', employee_count: 2 },
    { id: 5, name: 'Logistics', employee_count: 1 },
  ];

  const employees = [
    {
      id: 1,
      zk_uid: 101,
      zk_userid: '0023',
      name: 'Abebe Kebede',
      card_no: '4491201',
      role: 0,
      employee_no: 'EMP-0023',
      department_id: 1,
      department_name: 'Production',
      employment_date: '2022-03-14',
      pay_type: 'salary',
      hourly_rate: null,
      salary: 18500,
      active: 1,
    },
    {
      id: 2,
      zk_uid: 102,
      zk_userid: '0308/2013',
      name: 'Selamawit Tadesse',
      card_no: '4491204',
      role: 0,
      employee_no: 'EMP-0308',
      department_id: 4,
      department_name: 'Finance & HR',
      employment_date: '2021-01-10',
      pay_type: 'salary',
      hourly_rate: null,
      salary: 26000,
      active: 1,
    },
    {
      id: 3,
      zk_uid: 103,
      zk_userid: '855',
      name: 'Dawit Mekonnen',
      card_no: '4491211',
      role: 0,
      employee_no: 'EMP-0855',
      department_id: 3,
      department_name: 'Engineering',
      employment_date: '2023-06-01',
      pay_type: 'salary',
      hourly_rate: null,
      salary: 31500,
      active: 1,
    },
    {
      id: 4,
      zk_uid: 104,
      zk_userid: '0177',
      name: 'Meron Girma',
      card_no: '4491219',
      role: 0,
      employee_no: 'EMP-0177',
      department_id: 2,
      department_name: 'Operations',
      employment_date: '2023-09-18',
      pay_type: 'hourly',
      hourly_rate: 120,
      salary: null,
      active: 1,
    },
    {
      id: 5,
      zk_uid: 105,
      zk_userid: '0412/2014',
      name: 'Yonas Bekele',
      card_no: '4491225',
      role: 0,
      employee_no: 'EMP-0412',
      department_id: 1,
      department_name: 'Production',
      employment_date: '2022-11-02',
      pay_type: 'hourly',
      hourly_rate: 95,
      salary: null,
      active: 1,
    },
    {
      id: 6,
      zk_uid: 106,
      zk_userid: '177',
      name: 'Hanna Alemu',
      card_no: '4491230',
      role: 0,
      employee_no: 'EMP-0178',
      department_id: 1,
      department_name: 'Production',
      employment_date: '2024-02-05',
      pay_type: 'hourly',
      hourly_rate: 95,
      salary: null,
      active: 1,
    },
    {
      id: 7,
      zk_uid: 107,
      zk_userid: '0510/2015',
      name: 'Bereket Haile',
      card_no: '4491234',
      role: 0,
      employee_no: 'EMP-0510',
      department_id: 5,
      department_name: 'Logistics',
      employment_date: '2020-08-22',
      pay_type: 'salary',
      hourly_rate: null,
      salary: 16200,
      active: 1,
    },
    {
      id: 8,
      zk_uid: 108,
      zk_userid: '0619',
      name: 'Tigist Wolde',
      card_no: '4491248',
      role: 14,
      employee_no: 'EMP-0619',
      department_id: 4,
      department_name: 'Finance & HR',
      employment_date: '2019-05-12',
      pay_type: 'salary',
      hourly_rate: null,
      salary: 34000,
      active: 1,
    },
    {
      id: 9,
      zk_uid: 109,
      zk_userid: '0701/2015',
      name: 'Samuel Tesfaye',
      card_no: '4491255',
      role: 0,
      employee_no: 'EMP-0701',
      department_id: 2,
      department_name: 'Operations',
      employment_date: '2024-01-15',
      pay_type: 'hourly',
      hourly_rate: 110,
      salary: null,
      active: 1,
    },
    {
      id: 10,
      zk_uid: 110,
      zk_userid: '0822',
      name: 'Rahel Desta',
      card_no: '4491260',
      role: 0,
      employee_no: 'EMP-0822',
      department_id: 3,
      department_name: 'Engineering',
      employment_date: '2022-07-04',
      pay_type: 'salary',
      hourly_rate: null,
      salary: 29500,
      active: 1,
    },
    {
      id: 11,
      zk_uid: 111,
      zk_userid: '0935',
      name: 'Fikru Assefa',
      card_no: '4491268',
      role: 0,
      employee_no: 'EMP-0935',
      department_id: 1,
      department_name: 'Production',
      employment_date: '2023-03-20',
      pay_type: 'hourly',
      hourly_rate: 90,
      salary: null,
      active: 1,
    },
    {
      id: 12,
      zk_uid: 112,
      zk_userid: '935',
      name: 'Nardos Solomon',
      card_no: '4491271',
      role: 0,
      employee_no: 'EMP-0936',
      department_id: 2,
      department_name: 'Operations',
      employment_date: '2024-04-01',
      pay_type: 'salary',
      hourly_rate: null,
      salary: 17400,
      active: 0,
    },
  ];

  const shifts = [
    {
      id: 1,
      name: 'Day shift',
      start_time: '08:30:00',
      end_time: '17:00:00',
      break_start: '12:30:00',
      break_end: '13:30:00',
      grace_period: 10,
      overtime_grace: 15,
      active: 1,
      assigned_count: 8,
    },
    {
      id: 2,
      name: 'Early floor shift',
      start_time: '06:00:00',
      end_time: '14:30:00',
      break_start: '10:30:00',
      break_end: '11:00:00',
      grace_period: 5,
      overtime_grace: 15,
      active: 1,
      assigned_count: 3,
    },
  ];

  const employeeShifts = [
    {
      id: 1,
      employee_id: 1,
      employee_name: 'Abebe Kebede',
      shift_id: 2,
      shift_name: 'Early floor shift',
      start_time: '06:00:00',
      end_time: '14:30:00',
      start_date: '2026-01-01',
      end_date: null,
    },
    {
      id: 2,
      employee_id: 5,
      employee_name: 'Yonas Bekele',
      shift_id: 2,
      shift_name: 'Early floor shift',
      start_time: '06:00:00',
      end_time: '14:30:00',
      start_date: '2026-01-01',
      end_date: null,
    },
    {
      id: 3,
      employee_id: 2,
      employee_name: 'Selamawit Tadesse',
      shift_id: 1,
      shift_name: 'Day shift',
      start_time: '08:30:00',
      end_time: '17:00:00',
      start_date: '2026-01-01',
      end_date: null,
    },
    {
      id: 4,
      employee_id: 3,
      employee_name: 'Dawit Mekonnen',
      shift_id: 1,
      shift_name: 'Day shift',
      start_time: '08:30:00',
      end_time: '17:00:00',
      start_date: '2026-01-01',
      end_date: null,
    },
  ];

  const calendarDays = [
    { day: isoOffset(-3), is_workday: 0, is_holiday: 0, name: 'Weekend' },
    { day: isoOffset(4), is_workday: 0, is_holiday: 0, name: 'Weekend' },
    { day: isoOffset(11), is_workday: 0, is_holiday: 1, name: 'Public holiday' },
  ];

  const activeEmps = employees.filter((e) => e.active === 1);
  const attendance = [];
  const rawLogs = [];
  let attId = 1;
  let logId = 1;

  for (let offset = 6; offset >= 0; offset -= 1) {
    const workDate = isoOffset(-offset);
    activeEmps.forEach((emp, idx) => {
      const hash = (idx * 7 + offset * 3) % 15;
      let status = 'present';
      let late = 0;
      let early = 0;
      let worked = 480;
      let ot = 0;
      let absentDays = 0;
      let checkIn = `${workDate} 08:26:00`;
      let checkOut = `${workDate} 17:04:00`;

      if (offset === 0 && emp.id === 6) {
        status = 'late';
        late = 24;
        worked = 456;
        checkIn = `${workDate} 08:54:00`;
      } else if (offset === 0 && emp.id === 9) {
        status = 'late';
        late = 41;
        worked = 439;
        checkIn = `${workDate} 09:11:00`;
      } else if (offset === 0 && emp.id === 11) {
        status = 'absent';
        worked = 0;
        absentDays = 1;
        checkIn = null;
        checkOut = null;
      } else if (offset === 0 && emp.id === 4) {
        status = 'leave';
        worked = 0;
        checkIn = null;
        checkOut = null;
      } else if (hash === 1) {
        status = 'late';
        late = 15 + (idx % 3) * 11;
        worked = 480 - late;
        checkIn = `${workDate} 08:${String(30 + late).padStart(2, '0')}:00`;
      } else if (hash === 4) {
        status = 'absent';
        worked = 0;
        absentDays = 1;
        checkIn = null;
        checkOut = null;
      } else if (hash === 9) {
        status = 'leave';
        worked = 0;
        checkIn = null;
        checkOut = null;
      } else if (idx % 4 === 0) {
        ot = 45 + (offset % 2) * 30;
        checkOut = `${workDate} 17:${String(45 + (offset % 2) * 15).padStart(2, '0')}:00`;
      }

      attendance.push({
        id: attId++,
        employee_id: emp.id,
        name: emp.name,
        employee_no: emp.employee_no,
        department_name: emp.department_name,
        department_id: emp.department_id,
        work_date: workDate,
        shift_id: emp.department_id === 1 ? 2 : 1,
        check_in: checkIn,
        check_out: checkOut,
        is_workday: 1,
        is_holiday: 0,
        status,
        late_minutes: late,
        early_leave_minutes: early,
        worked_minutes: worked,
        overtime_minutes: ot,
        absent_days: absentDays,
      });

      if (checkIn) {
        rawLogs.push({
          id: logId++,
          zk_uid: emp.zk_uid,
          employee_id: emp.id,
          employee_name: emp.name,
          punch_time: checkIn,
          status: 0,
          verify_mode: idx % 3 === 0 ? 15 : idx % 3 === 1 ? 1 : 2,
          synced_at: `${workDate} 09:30:00`,
        });
      }
      if (checkOut) {
        rawLogs.push({
          id: logId++,
          zk_uid: emp.zk_uid,
          employee_id: emp.id,
          employee_name: emp.name,
          punch_time: checkOut,
          status: 1,
          verify_mode: idx % 3 === 0 ? 15 : idx % 3 === 1 ? 1 : 2,
          synced_at: `${workDate} 18:00:00`,
        });
      }
    });
  }

  rawLogs.sort((a, b) => (a.punch_time < b.punch_time ? 1 : -1));

  const leaveRequests = [
    {
      id: 1,
      employee_id: 4,
      employee_name: 'Meron Girma',
      date_from: isoOffset(0),
      date_to: isoOffset(1),
      type: 'annual',
      hours: null,
      status: 'approved',
      created_at: `${isoOffset(-4)} 10:12:00`,
    },
    {
      id: 2,
      employee_id: 10,
      employee_name: 'Rahel Desta',
      date_from: isoOffset(3),
      date_to: isoOffset(5),
      type: 'annual',
      hours: null,
      status: 'pending',
      created_at: `${isoOffset(-1)} 14:40:00`,
    },
    {
      id: 3,
      employee_id: 5,
      employee_name: 'Yonas Bekele',
      date_from: isoOffset(-6),
      date_to: isoOffset(-6),
      type: 'sick',
      hours: 4,
      status: 'approved',
      created_at: `${isoOffset(-6)} 07:50:00`,
    },
  ];

  const corrections = [
    {
      id: 1,
      employee_id: 3,
      employee_name: 'Dawit Mekonnen',
      work_date: isoOffset(-2),
      check_in: `${isoOffset(-2)} 08:28:00`,
      check_out: `${isoOffset(-2)} 17:15:00`,
      note: 'Badge reader offline at north gate',
      created_by: 1,
      created_at: `${isoOffset(-1)} 09:05:00`,
    },
    {
      id: 2,
      employee_id: 7,
      employee_name: 'Bereket Haile',
      work_date: isoOffset(-4),
      check_in: `${isoOffset(-4)} 08:30:00`,
      check_out: `${isoOffset(-4)} 18:00:00`,
      note: 'Offsite delivery return',
      created_by: 1,
      created_at: `${isoOffset(-3)} 11:20:00`,
    },
  ];

  const payrollRuns = [
    {
      id: 1,
      period_start: '2026-11-01',
      period_end: '2026-11-30',
      description: 'November 2026 salary',
      status: 'approved',
      line_count: 11,
      total_net: 229450.5,
      created_at: '2026-12-01 09:00:00',
    },
    {
      id: 2,
      period_start: '2026-12-01',
      period_end: '2026-12-31',
      description: 'December 2026 draft payroll',
      status: 'draft',
      line_count: 11,
      total_net: 231840.25,
      created_at: `${isoOffset(0)} 08:15:00`,
    },
  ];

  const payrollLines = {};
  payrollRuns.forEach((run) => {
    payrollLines[run.id] = activeEmps.map((emp, idx) => {
      const regHours = emp.pay_type === 'salary' ? 173.33 : 160 + (idx % 3) * 4;
      const otHours = idx % 3 === 0 ? 6.5 : 0;
      const rate = emp.pay_type === 'salary' ? emp.salary / 173.33 : emp.hourly_rate;
      const gross = regHours * rate + otHours * rate * 1.5;
      const deductions = idx === 10 ? rate * 8 : 0;
      return {
        id: run.id * 100 + emp.id,
        run_id: run.id,
        employee_id: emp.id,
        employee_name: emp.name,
        employee_no: emp.employee_no,
        department_name: emp.department_name,
        regular_hours: Number(regHours.toFixed(2)),
        overtime_hours: otHours,
        late_minutes_total: idx % 4 === 1 ? 35 : 0,
        absent_days_total: idx === 10 ? 1 : 0,
        leave_days: idx === 3 ? 2 : 0,
        gross_pay: Number(gross.toFixed(2)),
        deductions: Number(deductions.toFixed(2)),
        net_pay: Number((gross - deductions).toFixed(2)),
      };
    });
  });

  const deviceUsers = activeEmps.map((emp, idx) => ({
    uid: emp.zk_uid,
    userid: emp.zk_userid,
    name: emp.name,
    role: emp.role,
    cardno: emp.card_no,
    fingerprint_count: (idx % 3) + 1,
    face_count: idx % 2 === 0 ? 1 : 0,
  }));

  return {
    departments,
    employees,
    shifts,
    employeeShifts,
    calendarDays,
    attendance,
    rawLogs,
    leaveRequests,
    corrections,
    payrollRuns,
    payrollLines,
    deviceUsers,
    nextIds: {
      employee: 20,
      shift: 10,
      employeeShift: 10,
      leave: 10,
      correction: 10,
      payroll: 10,
    },
  };
}
