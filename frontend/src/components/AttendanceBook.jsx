import React, { useState, useEffect, useMemo } from 'react';
import { attendanceAPI, employeeAPI } from '../services/api';
import DataTable from './DataTable';
import { generateGenericReportPDF } from '../utils/genericReportGenerator';
import {
  Calendar,
  CheckCircle,
  XCircle,
  Clock,
  RefreshCw,
  Users,
  ShieldCheck,
  UserMinus,
  UserCheck,
  Download,
  FileText,
  Search,
  BarChart2,
  Eye,
  X,
  Filter
} from 'lucide-react';
import { toast } from '../utils/feedback';
import '../styles/books.css';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const getTodayLocalYMD = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const toRecordYMD = (raw) => {
  if (!raw) return '';
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
};

const AttendanceBook = ({ mode = 'daily' }) => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => String(currentYear - i));

  const viewMode = mode === 'report' ? 'report' : 'daily';
  const [dailyTab, setDailyTab] = useState('mark'); // 'mark' | 'chart'
  const [employees, setEmployees] = useState([]);
  const [allAttendance, setAllAttendance] = useState([]);
  const [date, setDate] = useState(getTodayLocalYMD);
  const [dailySearch, setDailySearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [markingKey, setMarkingKey] = useState('');
  const [success, setSuccess] = useState(null);

  // Chart view filters
  const [chartMonth, setChartMonth] = useState(MONTHS[now.getMonth()]);
  const [chartYear, setChartYear] = useState(String(currentYear));
  const [chartSearch, setChartSearch] = useState('');
  const [detailEmployee, setDetailEmployee] = useState(null);

  // Report filters (mirrors Staff Attendance daily date behavior, with option to clear for All Dates)
  const [reportDate, setReportDate] = useState(getTodayLocalYMD);
  const [reportSearch, setReportSearch] = useState('');
  const [reportSubTab, setReportSubTab] = useState('summary'); // 'summary' | 'logs'

  const fetchData = async () => {
    setLoading(true);
    try {
      const [eRes, aRes] = await Promise.all([
        employeeAPI.get(),
        attendanceAPI.get()
      ]);
      setEmployees(Array.isArray(eRes.data) ? eRes.data : []);
      setAllAttendance(Array.isArray(aRes.data) ? aRes.data : []);
    } catch (err) {
      console.error('RAXWO Attendance: Fetch failed', err);
      toast.error('Failed to load attendance data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [mode]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'Active'),
    [employees]
  );

  const filteredDailyEmployees = useMemo(() => {
    const q = dailySearch.toLowerCase().trim();
    if (!q) return activeEmployees;
    return activeEmployees.filter(
      (e) =>
        (e.name || '').toLowerCase().includes(q) ||
        (e.role || '').toLowerCase().includes(q)
    );
  }, [activeEmployees, dailySearch]);

  const employeeNamesSet = useMemo(
    () => new Set(employees.map((e) => e.name).filter(Boolean)),
    [employees]
  );

  const activeNamesSet = useMemo(
    () => new Set(activeEmployees.map((e) => e.name).filter(Boolean)),
    [activeEmployees]
  );

  const validAttendance = useMemo(
    () => allAttendance.filter((r) => r.employee && employeeNamesSet.has(r.employee)),
    [allAttendance, employeeNamesSet]
  );

  const dayAttendance = useMemo(
    () => validAttendance.filter((r) => toRecordYMD(r.date) === date && activeNamesSet.has(r.employee)),
    [validAttendance, date, activeNamesSet]
  );

  // Monthly counts for the month of the currently selected date (shown on each employee card)
  const selectedMonthPrefix = date.slice(0, 7); // YYYY-MM
  const selectedMonthLabel = useMemo(() => {
    const [y, m] = selectedMonthPrefix.split('-');
    const monthName = MONTHS[Number(m) - 1] || '';
    return `${monthName.slice(0, 3)} ${y}`;
  }, [selectedMonthPrefix]);

  const cardCountsByEmployee = useMemo(() => {
    const map = {};
    validAttendance.forEach((r) => {
      const ymd = toRecordYMD(r.date);
      if (!ymd.startsWith(selectedMonthPrefix)) return;
      if (!map[r.employee]) map[r.employee] = { Present: 0, Absent: 0, Leave: 0, total: 0 };
      if (r.status === 'Present' || r.status === 'Absent' || r.status === 'Leave') {
        map[r.employee][r.status] += 1;
        map[r.employee].total += 1;
      }
    });
    return map;
  }, [validAttendance, selectedMonthPrefix]);

  const handleMark = async (employeeName, status) => {
    setMarkingKey(`${employeeName}-${status}`);
    try {
      await attendanceAPI.create({ employee: employeeName, date, status });
      setSuccess(`Marked ${employeeName} as ${status}`);
      await fetchData();
      setTimeout(() => setSuccess(null), 2500);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Failed to mark attendance.');
    } finally {
      setMarkingKey('');
    }
  };

  const handleMarkAllPresent = async () => {
    if (activeEmployees.length === 0) return;
    setLoading(true);
    try {
      await Promise.all(
        activeEmployees.map((emp) =>
          attendanceAPI.create({ employee: emp.name, date, status: 'Present' })
        )
      );
      setSuccess(`Marked all ${activeEmployees.length} active staff as Present`);
      await fetchData();
      setTimeout(() => setSuccess(null), 2500);
    } catch {
      toast.error('Failed to mark all present.');
    } finally {
      setLoading(false);
    }
  };

  const getStatus = (name) => {
    const record = dayAttendance.find((a) => a.employee === name);
    return record ? record.status : 'None';
  };

  // Report filtering (exclude deleted staff)
  const filteredReportRecords = useMemo(() => {
    const q = reportSearch.toLowerCase().trim();
    return validAttendance.filter((r) => {
      const ymd = toRecordYMD(r.date);
      if (!ymd) return false;
      if (reportDate && ymd !== reportDate) return false;
      if (q && !(r.employee || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [validAttendance, reportDate, reportSearch]);

  const reportPeriodLabel = reportDate || 'All Dates';

  const reportLogRows = useMemo(() => {
    const empByName = new Map(employees.map((e) => [e.name, e]));
    return [...filteredReportRecords]
      .sort((a, b) => toRecordYMD(b.date).localeCompare(toRecordYMD(a.date)))
      .map((r) => {
        const ymd = toRecordYMD(r.date);
        const emp = empByName.get(r.employee);
        return {
          dateStr: ymd,
          employee: r.employee,
          role: emp?.role || 'Staff',
          statusText: r.status,
          DATE: <strong>{ymd}</strong>,
          EMPLOYEE: <strong style={{ color: 'var(--text-main)' }}>{r.employee}</strong>,
          ROLE: emp?.role || 'Staff',
          STATUS: (
            <span
              className={`status-badge ${
                r.status === 'Present'
                  ? 'status-completed'
                  : r.status === 'Absent'
                    ? 'status-cancelled'
                    : 'status-active'
              }`}
            >
              {r.status}
            </span>
          )
        };
      });
  }, [filteredReportRecords, employees]);

  const buildEmployeePDF = (employeeName, role, records, periodLabel) => {
    const empLogs = records
      .filter((r) => r.employee === employeeName)
      .sort((a, b) => toRecordYMD(b.date).localeCompare(toRecordYMD(a.date)));
    const present = empLogs.filter((r) => r.status === 'Present').length;
    const absent = empLogs.filter((r) => r.status === 'Absent').length;
    const leave = empLogs.filter((r) => r.status === 'Leave').length;

    const rows = empLogs.map((r) => ({
      DATE: toRecordYMD(r.date),
      EMPLOYEE: employeeName,
      ROLE: role,
      STATUS: r.status
    }));

    rows.push({
      DATE: 'TOTAL SUMMARY',
      EMPLOYEE: `${employeeName} (${role})`,
      ROLE: `Present: ${present} | Absent: ${absent} | Leave: ${leave}`,
      STATUS: `Total: ${empLogs.length}`
    });

    generateGenericReportPDF(
      `Attendance Report — ${employeeName} (${periodLabel})`,
      ['DATE', 'EMPLOYEE', 'ROLE', 'STATUS'],
      rows
    );
  };

  const handleDownloadIndividualPDF = (employeeName, role) => {
    buildEmployeePDF(employeeName, role, filteredReportRecords, reportPeriodLabel);
  };

  const handleDownloadEmployeeMonthPDF = (employeeName, role) => {
    const monthRecords = validAttendance.filter((r) =>
      toRecordYMD(r.date).startsWith(selectedMonthPrefix)
    );
    buildEmployeePDF(employeeName, role, monthRecords, selectedMonthLabel);
  };

  const reportSummaryRows = useMemo(() => {
    const q = reportSearch.toLowerCase().trim();
    const empByName = new Map(employees.map((e) => [e.name, e]));
    const namesSet = new Set(employees.map((e) => e.name).filter(Boolean));

    const rows = Array.from(namesSet)
      .filter((name) => !q || name.toLowerCase().includes(q))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => {
        const emp = empByName.get(name);
        const empRecords = filteredReportRecords.filter((r) => r.employee === name);
        const present = empRecords.filter((r) => r.status === 'Present').length;
        const absent = empRecords.filter((r) => r.status === 'Absent').length;
        const leave = empRecords.filter((r) => r.status === 'Leave').length;
        const total = present + absent + leave;
        const rate = total > 0 ? `${Math.round((present / total) * 100)}%` : '—';

        return {
          name,
          role: emp?.role || 'Staff',
          present,
          absent,
          leave,
          total,
          rate,
          EMPLOYEE: <strong style={{ color: 'var(--text-main)' }}>{name}</strong>,
          ROLE: <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>{emp?.role || 'Staff'}</span>,
          PRESENT: <strong style={{ color: 'var(--success)' }}>{present}</strong>,
          ABSENT: <strong style={{ color: absent > 0 ? 'var(--danger)' : 'var(--text-dim)' }}>{absent}</strong>,
          LEAVE: <strong style={{ color: leave > 0 ? '#d97706' : 'var(--text-dim)' }}>{leave}</strong>,
          'TOTAL MARKED': <strong>{total}</strong>,
          'ATTENDANCE %': total > 0 ? (
            <span className={`status-badge ${(present / total) >= 0.8 ? 'status-completed' : 'status-active'}`}>
              {rate}
            </span>
          ) : (
            <span style={{ color: 'var(--text-dim)', fontWeight: 700 }}>—</span>
          ),
          REPORT: (
            <button
              type="button"
              className="secondary-btn"
              onClick={(e) => {
                e.stopPropagation();
                handleDownloadIndividualPDF(name, emp?.role || 'Staff');
              }}
              title={`Download separate attendance report for ${name}`}
              style={{ height: '32px', padding: '0 10px', fontSize: '0.75rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <Download size={13} />
              <span>PDF</span>
            </button>
          )
        };
      });

    return rows;
  }, [employees, filteredReportRecords, reportSearch, reportLogRows, reportPeriodLabel]);

  const reportTotals = useMemo(() => {
    const present = filteredReportRecords.filter((r) => r.status === 'Present').length;
    const absent = filteredReportRecords.filter((r) => r.status === 'Absent').length;
    const leave = filteredReportRecords.filter((r) => r.status === 'Leave').length;
    const total = present + absent + leave;
    const avgRate = total > 0 ? `${Math.round((present / total) * 100)}%` : '0%';
    return { present, absent, leave, total, avgRate };
  }, [filteredReportRecords]);

  const handleDownloadPDF = () => {
    if (reportSubTab === 'summary') {
      generateGenericReportPDF(
        `Staff Attendance Summary — ${reportPeriodLabel}`,
        ['EMPLOYEE', 'ROLE', 'PRESENT', 'ABSENT', 'LEAVE', 'TOTAL MARKED', 'ATTENDANCE %'],
        reportSummaryRows.map((r) => ({
          EMPLOYEE: r.name,
          ROLE: r.role,
          PRESENT: String(r.present),
          ABSENT: String(r.absent),
          LEAVE: String(r.leave),
          'TOTAL MARKED': String(r.total),
          'ATTENDANCE %': r.rate
        }))
      );
    } else {
      generateGenericReportPDF(
        `Staff Attendance Log — ${reportPeriodLabel}`,
        ['DATE', 'EMPLOYEE', 'ROLE', 'STATUS'],
        reportLogRows.map((r) => ({
          DATE: r.dateStr,
          EMPLOYEE: r.employee,
          ROLE: r.role,
          STATUS: r.statusText
        }))
      );
    }
  };

  const handleExportCSV = () => {
    const csvRows = reportSubTab === 'summary'
      ? [
          ['Staff Attendance Summary', reportPeriodLabel],
          [],
          ['Employee', 'Role', 'Present', 'Absent', 'Leave', 'Total Marked', 'Attendance %'],
          ...reportSummaryRows.map((r) => [r.name, r.role, r.present, r.absent, r.leave, r.total, r.rate])
        ]
      : [
          ['Staff Attendance Daily Log', reportPeriodLabel],
          [],
          ['Date', 'Employee', 'Role', 'Status'],
          ...reportLogRows.map((r) => [r.dateStr, r.employee, r.role, r.statusText])
        ];

    const csvContent = 'data:text/csv;charset=utf-8,' + csvRows.map((row) => row.join(',')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Attendance_${reportSubTab}_${reportDate || 'All_Dates'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadDailyPDF = () => {
    const rows = activeEmployees.map((emp) => {
      const mCount = cardCountsByEmployee[emp.name] || { Present: 0, Absent: 0, Leave: 0 };
      const st = getStatus(emp.name);
      return {
        EMPLOYEE: emp.name,
        ROLE: emp.role || 'Staff',
        'TODAY STATUS': st === 'None' ? 'Not Marked' : st,
        [`${selectedMonthLabel.toUpperCase()} PRESENT`]: String(mCount.Present),
        ABSENT: String(mCount.Absent),
        LEAVE: String(mCount.Leave)
      };
    });

    generateGenericReportPDF(
      `Daily Staff Attendance — ${date}`,
      ['EMPLOYEE', 'ROLE', 'TODAY STATUS', `${selectedMonthLabel.toUpperCase()} PRESENT`, 'ABSENT', 'LEAVE'],
      rows
    );
  };

  const handleDownloadDailyCSV = () => {
    const csvRows = [
      ['Daily Staff Attendance Report', date],
      [],
      ['Employee', 'Role', 'Today Status', `${selectedMonthLabel} Present`, `${selectedMonthLabel} Absent`, `${selectedMonthLabel} Leave`],
      ...activeEmployees.map((emp) => {
        const mCount = cardCountsByEmployee[emp.name] || { Present: 0, Absent: 0, Leave: 0 };
        const st = getStatus(emp.name);
        return [
          emp.name,
          emp.role || 'Staff',
          st === 'None' ? 'Not Marked' : st,
          mCount.Present,
          mCount.Absent,
          mCount.Leave
        ];
      })
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + csvRows.map((row) => row.join(',')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Daily_Attendance_${date}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const chartMonthIndex = Math.max(0, MONTHS.indexOf(chartMonth));
  const chartMonthPrefix = `${chartYear}-${String(chartMonthIndex + 1).padStart(2, '0')}`;

  const chartMonthRecords = useMemo(
    () => validAttendance.filter((r) => toRecordYMD(r.date).startsWith(chartMonthPrefix)),
    [validAttendance, chartMonthPrefix]
  );

  const chartStaffStats = useMemo(() => {
    const q = chartSearch.toLowerCase().trim();
    const empByName = new Map(employees.map((e) => [e.name, e]));
    const namesSet = new Set(employees.map((e) => e.name).filter(Boolean));
    return Array.from(namesSet)
      .filter((name) => !q || name.toLowerCase().includes(q))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => {
        const emp = empByName.get(name);
        const recs = chartMonthRecords.filter((r) => r.employee === name);
        const present = recs.filter((r) => r.status === 'Present').length;
        const absent = recs.filter((r) => r.status === 'Absent').length;
        const leave = recs.filter((r) => r.status === 'Leave').length;
        const total = present + absent + leave;
        const rateNum = total > 0 ? Math.round((present / total) * 100) : 0;
        return {
          name,
          role: emp?.role || 'Staff',
          present,
          absent,
          leave,
          total,
          rateNum,
          rateLabel: total > 0 ? `${rateNum}%` : '—'
        };
      });
  }, [employees, chartMonthRecords, chartSearch]);

  const chartTableRows = useMemo(
    () =>
      chartStaffStats.map((s) => ({
        EMPLOYEE: <strong style={{ color: 'var(--text-main)' }}>{s.name}</strong>,
        ROLE: (
          <span
            className="status-badge status-confirmed"
            style={{ background: 'var(--bg-side)', color: 'var(--text-main)' }}
          >
            {s.role}
          </span>
        ),
        PRESENT: <strong style={{ color: 'var(--success)' }}>{s.present}</strong>,
        ABSENT: (
          <strong style={{ color: s.absent > 0 ? 'var(--danger)' : 'var(--text-dim)' }}>
            {s.absent}
          </strong>
        ),
        LEAVE: (
          <strong style={{ color: s.leave > 0 ? '#d97706' : 'var(--text-dim)' }}>
            {s.leave}
          </strong>
        ),
        'TOTAL MARKED': <strong>{s.total}</strong>,
        'ATTENDANCE %': (
          <span
            className={`status-badge ${
              s.total > 0 && s.rateNum >= 80 ? 'status-completed' : 'status-active'
            }`}
          >
            {s.rateLabel}
          </span>
        ),
        DETAILS: (
          <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
            <button
              type="button"
              className="booking-btn-view"
              onClick={(e) => {
                e.stopPropagation();
                setDetailEmployee(s);
              }}
              style={{ padding: '5px 10px', fontSize: '0.75rem' }}
            >
              <Eye size={14} />
              <span>View</span>
            </button>
            <button
              type="button"
              className="booking-btn-view"
              onClick={(e) => {
                e.stopPropagation();
                buildEmployeePDF(s.name, s.role, chartMonthRecords, `${chartMonth} ${chartYear}`);
              }}
              title={`Download ${chartMonth} ${chartYear} PDF for ${s.name}`}
              style={{ padding: '5px 10px', fontSize: '0.75rem' }}
            >
              <Download size={14} />
              <span>PDF</span>
            </button>
          </div>
        )
      })),
    [chartStaffStats, chartMonthRecords, chartMonth, chartYear]
  );

  const detailEmployeeLogs = useMemo(() => {
    if (!detailEmployee) return [];
    return chartMonthRecords
      .filter((r) => r.employee === detailEmployee.name)
      .sort((a, b) => toRecordYMD(b.date).localeCompare(toRecordYMD(a.date)));
  }, [detailEmployee, chartMonthRecords]);

  const chartTotals = useMemo(() => {
    const present = chartMonthRecords.filter((r) => r.status === 'Present').length;
    const absent = chartMonthRecords.filter((r) => r.status === 'Absent').length;
    const leave = chartMonthRecords.filter((r) => r.status === 'Leave').length;
    const total = present + absent + leave;
    const rateNum = total > 0 ? Math.round((present / total) * 100) : 0;
    return { present, absent, leave, total, rateNum };
  }, [chartMonthRecords]);

  const maxChartStaffTotal = Math.max(1, ...chartStaffStats.map((s) => s.total));

  const unmarkedCount = activeEmployees.filter((e) => getStatus(e.name) === 'None').length;

  return (
    <div className="book-container">
      {/* ── Header ── */}
      <div className="book-header" style={{ marginBottom: '12px' }}>
        <div className="header-title">
          <h2>
            {viewMode === 'daily'
              ? dailyTab === 'chart'
                ? 'View Attendance Chart'
                : 'Daily Attendance'
              : 'Attendance Report'}
          </h2>
          <p className="header-subtitle">Staff Operations &amp; Attendance Count</p>
        </div>

        {viewMode === 'daily' ? (
          <div className="book-header-actions">
            <div className="tab-switcher" style={{ margin: 0 }}>
              <button
                type="button"
                className={dailyTab === 'mark' ? 'active-tab' : ''}
                onClick={() => setDailyTab('mark')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <CheckCircle size={15} />
                <span>Mark Attendance</span>
              </button>
              <button
                type="button"
                className={dailyTab === 'chart' ? 'active-tab' : ''}
                onClick={() => setDailyTab('chart')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <BarChart2 size={15} />
                <span>View Attendance</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="book-header-actions">
            <div className="tab-switcher" style={{ margin: 0 }}>
              <button
                type="button"
                className={reportSubTab === 'summary' ? 'active-tab' : ''}
                onClick={() => setReportSubTab('summary')}
              >
                Staff Count Summary
              </button>
              <button
                type="button"
                className={reportSubTab === 'logs' ? 'active-tab' : ''}
                onClick={() => setReportSubTab('logs')}
              >
                Daily Log
              </button>
            </div>
          </div>
        )}
      </div>

      {viewMode === 'daily' && dailyTab === 'mark' ? (
        <>
          <div className="book-filters book-filters-standalone">
            <div className="bf-top-row" style={{ gap: '10px' }}>
              <div className="search-box-unified" style={{ maxWidth: '380px' }}>
                <Search className="search-icon" size={18} />
                <input
                  type="text"
                  placeholder="Search staff by name or role..."
                  value={dailySearch}
                  onChange={(e) => setDailySearch(e.target.value)}
                />
                {dailySearch && (
                  <button
                    type="button"
                    className="search-clear-btn"
                    onClick={() => setDailySearch('')}
                    title="Clear search"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <div className="bf-action-btns" style={{ gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleDownloadDailyCSV}
                  disabled={activeEmployees.length === 0}
                  style={{ height: '40px', padding: '0 12px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}
                >
                  <FileText size={15} /> <span>CSV</span>
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleDownloadDailyPDF}
                  disabled={activeEmployees.length === 0}
                  style={{ height: '40px', padding: '0 12px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}
                >
                  <Download size={15} /> <span>Download Report</span>
                </button>
                {activeEmployees.length > 0 && (
                  <button
                    type="button"
                    className="add-btn"
                    onClick={handleMarkAllPresent}
                    disabled={loading}
                    style={{ height: '40px', padding: '0 14px', fontSize: '0.82rem' }}
                  >
                    <CheckCircle size={16} /> <span>Mark All Present</span>
                  </button>
                )}
              </div>
            </div>

            <div className="bf-tabs-row">
              <div className="period-filter-bar" style={{ width: 'auto' }}>
                <div className="period-select-wrapper period-date-wrapper" style={{ width: '158px' }}>
                  <Calendar size={16} />
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    aria-label="Attendance Date"
                  />
                </div>
                <button
                  type="button"
                  className={`period-quick-btn ${date === getTodayLocalYMD() ? 'active' : ''}`}
                  onClick={() => setDate(getTodayLocalYMD())}
                  title="Jump to today"
                >
                  Today
                </button>
                <button className="utility-icon-btn" onClick={fetchData} title="Refresh">
                  <RefreshCw size={16} className={loading ? 'spinner' : ''} />
                </button>
              </div>
            </div>
          </div>

          {/* ── Daily Summary ── */}
          <div className="book-summary" style={{ marginBottom: '16px' }}>
            <div className="summary-item">
              <label>Active Force</label>
              <h3>{activeEmployees.length} {activeEmployees.length === 1 ? 'Member' : 'Members'}</h3>
              <Users size={16} color="var(--accent)" style={{ position: 'absolute', top: '16px', right: '16px', opacity: 0.25 }} />
            </div>
            <div className="summary-item">
              <label>Present</label>
              <h3 style={{ color: 'var(--success)' }}>{dayAttendance.filter((a) => a.status === 'Present').length} On-Duty</h3>
              <UserCheck size={16} color="var(--success)" style={{ position: 'absolute', top: '16px', right: '16px', opacity: 0.25 }} />
            </div>
            <div className="summary-item">
              <label>Absent / Leave / Unmarked</label>
              <div className="attendance-kpi-pills">
                <span className="att-pill att-pill-absent">{dayAttendance.filter((a) => a.status === 'Absent').length} Absent</span>
                <span className="att-pill att-pill-leave">{dayAttendance.filter((a) => a.status === 'Leave').length} Leave</span>
                <span className="att-pill att-pill-unmarked">{unmarkedCount} Unmarked</span>
              </div>
              <UserMinus size={16} color="var(--danger)" style={{ position: 'absolute', top: '16px', right: '16px', opacity: 0.25 }} />
            </div>
          </div>

          {success && (
            <div className="form-info-banner" style={{ background: 'var(--success)', color: '#fff', border: 'none', marginBottom: '16px' }}>
              <ShieldCheck size={18} /> {success}
            </div>
          )}

          {activeEmployees.length === 0 ? (
            <div className="compliance-card" style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-dim)' }}>
              <Users size={36} style={{ opacity: 0.25, marginBottom: '10px' }} />
              <p style={{ margin: 0, fontWeight: 700 }}>No active staff members found.</p>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem' }}>Register active employees under Staff &amp; CRM → Our Team first.</p>
            </div>
          ) : filteredDailyEmployees.length === 0 ? (
            <div className="compliance-card" style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--text-dim)' }}>
              <Search size={30} style={{ opacity: 0.25, marginBottom: '8px' }} />
              <p style={{ margin: 0, fontWeight: 700 }}>No staff members match "{dailySearch}".</p>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setDailySearch('')}
                style={{ marginTop: '12px', height: '36px', padding: '0 14px', fontSize: '0.8rem' }}
              >
                Clear Search
              </button>
            </div>
          ) : (
            <div className="attendance-grid">
              {filteredDailyEmployees.map((emp) => {
                const status = getStatus(emp.name);
                const mCount = cardCountsByEmployee[emp.name] || { Present: 0, Absent: 0, Leave: 0, total: 0 };
                const btnBase = {
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1.5px solid var(--border)',
                  background: 'var(--bg-main)',
                  color: 'var(--text-main)',
                  transition: 'all 0.15s ease'
                };

                return (
                  <div key={emp._id} className="attendance-staff-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontWeight: 800, fontSize: '0.98rem', color: 'var(--text-main)', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {emp.name}
                        </p>
                        <p style={{ fontSize: '0.72rem', color: 'var(--text-dim)', margin: '2px 0 0', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          {emp.role}
                        </p>
                      </div>
                      <span
                        className={`status-badge ${
                          status === 'Present'
                            ? 'status-completed'
                            : status === 'Absent'
                              ? 'status-cancelled'
                              : status === 'Leave'
                                ? 'status-active'
                                : ''
                        }`}
                        style={status === 'None' ? { background: 'var(--bg-main)', color: 'var(--text-dim)' } : undefined}
                      >
                        {status === 'None' ? 'Not Marked' : status}
                      </span>
                    </div>

                    {/* Monthly Attendance Count Strip */}
                    <div className="attendance-card-count-bar">
                      <span style={{ color: 'var(--text-dim)' }}>{selectedMonthLabel}:</span>
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ color: 'var(--success)' }}>Present: {mCount.Present}</span>
                        <span style={{ color: 'var(--danger)' }}>Absent: {mCount.Absent}</span>
                        <span style={{ color: '#d97706' }}>Leave: {mCount.Leave}</span>
                        <button
                          type="button"
                          onClick={() => handleDownloadEmployeeMonthPDF(emp.name, emp.role || 'Staff')}
                          title={`Download ${selectedMonthLabel} PDF report for ${emp.name}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '3px 9px',
                            borderRadius: '7px',
                            border: '1px solid var(--border)',
                            background: 'var(--bg-card)',
                            color: 'var(--primary)',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <Download size={12} /> PDF
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'nowrap' }}>
                      <button
                        type="button"
                        disabled={markingKey === `${emp.name}-Present`}
                        onClick={() => handleMark(emp.name, 'Present')}
                        style={{
                          ...btnBase,
                          flex: 1,
                          justifyContent: 'center',
                          ...(status === 'Present'
                            ? { background: '#10b981', borderColor: '#10b981', color: '#fff' }
                            : {})
                        }}
                      >
                        <CheckCircle size={14} /> Present
                      </button>
                      <button
                        type="button"
                        disabled={markingKey === `${emp.name}-Absent`}
                        onClick={() => handleMark(emp.name, 'Absent')}
                        style={{
                          ...btnBase,
                          flex: 1,
                          justifyContent: 'center',
                          ...(status === 'Absent'
                            ? { background: '#ef4444', borderColor: '#ef4444', color: '#fff' }
                            : {})
                        }}
                      >
                        <XCircle size={14} /> Absent
                      </button>
                      <button
                        type="button"
                        disabled={markingKey === `${emp.name}-Leave`}
                        onClick={() => handleMark(emp.name, 'Leave')}
                        style={{
                          ...btnBase,
                          flex: 1,
                          justifyContent: 'center',
                          ...(status === 'Leave'
                            ? { background: '#f59e0b', borderColor: '#f59e0b', color: '#fff' }
                            : {})
                        }}
                      >
                        <Clock size={14} /> Leave
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : viewMode === 'daily' && dailyTab === 'chart' ? (
        <>
          {/* ── Chart View Filters ── */}
          <div className="book-filters book-filters-standalone">
            <div className="bf-top-row" style={{ gap: '10px' }}>
              <div className="period-filter-bar" style={{ flex: 1, width: 'auto' }}>
                <div className="period-select-wrapper">
                  <Calendar size={16} />
                  <select
                    aria-label="Filter Chart by Month"
                    value={chartMonth}
                    onChange={(e) => setChartMonth(e.target.value)}
                  >
                    {MONTHS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div className="period-select-wrapper">
                  <Filter size={16} />
                  <select
                    aria-label="Filter Chart by Year"
                    value={chartYear}
                    onChange={(e) => setChartYear(e.target.value)}
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>

                <div className="search-box-unified" style={{ flex: '1 1 160px', minWidth: '140px', maxWidth: '260px' }}>
                  <Search className="search-icon" size={16} />
                  <input
                    type="text"
                    placeholder="Search staff name..."
                    value={chartSearch}
                    onChange={(e) => setChartSearch(e.target.value)}
                    style={{ height: '40px' }}
                  />
                </div>
                <button className="utility-icon-btn" onClick={fetchData} title="Refresh">
                  <RefreshCw size={16} className={loading ? 'spinner' : ''} />
                </button>
              </div>

              <div className="bf-action-btns">
                <button
                  type="button"
                  className="add-btn"
                  style={{ height: '40px', padding: '0 16px', fontSize: '0.82rem' }}
                  onClick={() =>
                    generateGenericReportPDF(
                      `Staff Attendance Summary — ${chartMonth} ${chartYear}`,
                      ['EMPLOYEE', 'ROLE', 'PRESENT', 'ABSENT', 'LEAVE', 'TOTAL MARKED', 'ATTENDANCE %'],
                      chartStaffStats.map((s) => ({
                        EMPLOYEE: s.name,
                        ROLE: s.role,
                        PRESENT: String(s.present),
                        ABSENT: String(s.absent),
                        LEAVE: String(s.leave),
                        'TOTAL MARKED': String(s.total),
                        'ATTENDANCE %': s.rateLabel
                      }))
                    )
                  }
                >
                  <Download size={15} /> <span>Download Report</span>
                </button>
              </div>
            </div>
          </div>

          {/* ── Chart KPIs ── */}
          <div className="book-summary" style={{ marginBottom: '16px' }}>
            <div className="summary-item">
              <label>Staff Tracked</label>
              <h3>{chartStaffStats.length} Members</h3>
              <Users size={16} color="var(--accent)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
            </div>
            <div className="summary-item">
              <label>Present ({chartMonth.slice(0, 3)} {chartYear})</label>
              <h3 style={{ color: 'var(--success)' }}>{chartTotals.present} Days</h3>
              <UserCheck size={16} color="var(--success)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
            </div>
            <div className="summary-item">
              <label>Absent / Leave</label>
              <div className="attendance-kpi-pills">
                <span className="att-pill att-pill-absent">{chartTotals.absent} Absent</span>
                <span className="att-pill att-pill-leave">{chartTotals.leave} Leave</span>
              </div>
              <UserMinus size={16} color="var(--danger)" style={{ position: 'absolute', top: '16px', right: '16px', opacity: 0.25 }} />
            </div>
            <div className="summary-item">
              <label>Attendance Rate</label>
              <h3 style={{ color: 'var(--accent)' }}>{chartTotals.rateNum}%</h3>
              <BarChart2 size={16} color="var(--accent)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
            </div>
          </div>

          {/* ── Charts Row: Staff Bar Chart + Donut Breakdown ── */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' }}>
            {/* Staff Stacked Horizontal Bar Chart */}
            <div className="compliance-card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-main)' }}>
                    Staff Attendance Bar Chart
                  </h4>
                  <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 600 }}>
                    {chartMonth} {chartYear} — Present vs Absent vs Leave
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '10px', fontSize: '0.72rem', fontWeight: 700 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--success)' }}>
                    <span style={{ width: '9px', height: '9px', borderRadius: '3px', background: '#10b981' }} /> Present
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--danger)' }}>
                    <span style={{ width: '9px', height: '9px', borderRadius: '3px', background: '#ef4444' }} /> Absent
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#d97706' }}>
                    <span style={{ width: '9px', height: '9px', borderRadius: '3px', background: '#f59e0b' }} /> Leave
                  </span>
                </div>
              </div>

              {chartStaffStats.length === 0 ? (
                <p style={{ color: 'var(--text-dim)', fontSize: '0.84rem', textAlign: 'center', padding: '24px 0' }}>
                  No staff attendance data for {chartMonth} {chartYear}.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {chartStaffStats.map((s) => {
                    const pW = (s.present / maxChartStaffTotal) * 100;
                    const aW = (s.absent / maxChartStaffTotal) * 100;
                    const lW = (s.leave / maxChartStaffTotal) * 100;
                    return (
                      <div key={s.name} style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                          <div>
                            <strong style={{ color: 'var(--text-main)' }}>{s.name}</strong>
                            <span style={{ color: 'var(--text-dim)', marginLeft: '6px', fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 700 }}>
                              {s.role}
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.74rem', fontWeight: 700 }}>
                            <span style={{ color: '#10b981' }}>P:{s.present}</span>
                            <span style={{ color: '#ef4444' }}>A:{s.absent}</span>
                            <span style={{ color: '#f59e0b' }}>L:{s.leave}</span>
                            <span className="status-badge status-completed" style={{ padding: '2px 7px', fontSize: '0.7rem' }}>
                              {s.rateLabel}
                            </span>
                          </div>
                        </div>
                        <div
                          style={{
                            width: '100%',
                            height: '14px',
                            borderRadius: '999px',
                            background: 'var(--bg-main)',
                            border: '1px solid var(--border-soft)',
                            overflow: 'hidden',
                            display: 'flex'
                          }}
                          title={`${s.name}: Present ${s.present}, Absent ${s.absent}, Leave ${s.leave}`}
                        >
                          {pW > 0 && <div style={{ width: `${pW}%`, background: '#10b981', transition: 'width 0.35s ease' }} />}
                          {aW > 0 && <div style={{ width: `${aW}%`, background: '#ef4444', transition: 'width 0.35s ease' }} />}
                          {lW > 0 && <div style={{ width: `${lW}%`, background: '#f59e0b', transition: 'width 0.35s ease' }} />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Overall Distribution Donut Chart */}
            <div className="compliance-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-main)' }}>
                  Monthly Attendance Breakdown
                </h4>
                <p style={{ margin: '2px 0 16px', fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 600 }}>
                  {chartMonth} {chartYear} — Overall Status Share
                </p>
              </div>

              {(() => {
                const r = 54;
                const c = 2 * Math.PI * r;
                const tot = Math.max(1, chartTotals.total);
                const pLen = (chartTotals.present / tot) * c;
                const aLen = (chartTotals.absent / tot) * c;
                const lLen = (chartTotals.leave / tot) * c;
                return (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', flexWrap: 'wrap', gap: '20px', padding: '6px 0' }}>
                    <div style={{ position: 'relative', width: '148px', height: '148px', flexShrink: 0 }}>
                      <svg viewBox="0 0 140 140" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
                        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--bg-main)" strokeWidth="18" />
                        {chartTotals.total > 0 && (
                          <>
                            <circle
                              cx="70" cy="70" r={r} fill="none" stroke="#10b981" strokeWidth="18"
                              strokeDasharray={`${pLen} ${c}`} strokeDashoffset={0}
                            />
                            <circle
                              cx="70" cy="70" r={r} fill="none" stroke="#ef4444" strokeWidth="18"
                              strokeDasharray={`${aLen} ${c}`} strokeDashoffset={-pLen}
                            />
                            <circle
                              cx="70" cy="70" r={r} fill="none" stroke="#f59e0b" strokeWidth="18"
                              strokeDasharray={`${lLen} ${c}`} strokeDashoffset={-(pLen + aLen)}
                            />
                          </>
                        )}
                      </svg>
                      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                        <span style={{ fontSize: '1.35rem', fontWeight: 900, color: 'var(--text-main)' }}>
                          {chartTotals.rateNum}%
                        </span>
                        <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase' }}>
                          Present
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', minWidth: '150px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', fontSize: '0.82rem' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 700, color: 'var(--text-main)' }}>
                          <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#10b981' }} /> Present
                        </span>
                        <strong style={{ color: '#10b981' }}>{chartTotals.present}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', fontSize: '0.82rem' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 700, color: 'var(--text-main)' }}>
                          <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#ef4444' }} /> Absent
                        </span>
                        <strong style={{ color: '#ef4444' }}>{chartTotals.absent}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', fontSize: '0.82rem' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 700, color: 'var(--text-main)' }}>
                          <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#f59e0b' }} /> Leave
                        </span>
                        <strong style={{ color: '#f59e0b' }}>{chartTotals.leave}</strong>
                      </div>
                      <div style={{ borderTop: '1px solid var(--border-soft)', paddingTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-dim)', fontWeight: 700 }}>
                        <span>Total Marked</span>
                        <strong style={{ color: 'var(--text-main)' }}>{chartTotals.total}</strong>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* ── Staff Attendance Details Table ── */}
          <div className="compliance-card" style={{ marginTop: '16px' }}>
            <div style={{ padding: '16px 20px 6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-main)' }}>
                  Staff Attendance Count &amp; Details ({chartMonth} {chartYear})
                </h4>
                <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 600 }}>
                  Click View to inspect date-by-date attendance details for any staff member
                </p>
              </div>
            </div>
            <DataTable
              columns={['EMPLOYEE', 'ROLE', 'PRESENT', 'ABSENT', 'LEAVE', 'TOTAL MARKED', 'ATTENDANCE %', 'DETAILS']}
              data={chartTableRows}
              loading={loading}
              emptyMessage={`No attendance records found for ${chartMonth} ${chartYear}.`}
            />
          </div>

          {detailEmployee && (
            <div
              className="modal-overlay"
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.5)',
                backdropFilter: 'blur(4px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 1200,
                padding: '16px'
              }}
              onClick={() => setDetailEmployee(null)}
            >
              <div
                className="compliance-card"
                style={{
                  width: '100%',
                  maxWidth: '520px',
                  maxHeight: '82vh',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                  padding: 0
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--text-main)' }}>
                      {detailEmployee.name}
                    </h4>
                    <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 700 }}>
                      {detailEmployee.role} · {chartMonth} {chartYear}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="utility-icon-btn"
                    onClick={() => setDetailEmployee(null)}
                    aria-label="Close"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-soft)', display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '0.8rem', fontWeight: 700 }}>
                  <span style={{ color: '#10b981' }}>Present: {detailEmployee.present}</span>
                  <span style={{ color: '#ef4444' }}>Absent: {detailEmployee.absent}</span>
                  <span style={{ color: '#d97706' }}>Leave: {detailEmployee.leave}</span>
                  <span style={{ color: 'var(--text-main)' }}>Total: {detailEmployee.total}</span>
                  <span style={{ color: 'var(--accent)', marginLeft: 'auto' }}>Rate: {detailEmployee.rateLabel}</span>
                </div>

                <div style={{ padding: '14px 20px', overflowY: 'auto', flex: 1 }}>
                  {detailEmployeeLogs.length === 0 ? (
                    <p style={{ textAlign: 'center', color: 'var(--text-dim)', fontSize: '0.84rem', margin: '18px 0' }}>
                      No marked attendance dates for {chartMonth} {chartYear}.
                    </p>
                  ) : (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--border)' }}>
                          <th style={{ textAlign: 'left', padding: '8px 6px', color: 'var(--text-dim)', fontSize: '0.72rem' }}>DATE</th>
                          <th style={{ textAlign: 'right', padding: '8px 6px', color: 'var(--text-dim)', fontSize: '0.72rem' }}>STATUS</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailEmployeeLogs.map((log, idx) => (
                          <tr key={log._id || idx} style={{ borderBottom: '1px solid var(--border-soft)' }}>
                            <td style={{ padding: '9px 6px', fontWeight: 700, color: 'var(--text-main)' }}>
                              {toRecordYMD(log.date)}
                            </td>
                            <td style={{ padding: '9px 6px', textAlign: 'right' }}>
                              <span
                                className={`status-badge ${
                                  log.status === 'Present'
                                    ? 'status-completed'
                                    : log.status === 'Absent'
                                      ? 'status-cancelled'
                                      : 'status-active'
                                }`}
                              >
                                {log.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    className="add-btn"
                    onClick={() =>
                      buildEmployeePDF(
                        detailEmployee.name,
                        detailEmployee.role,
                        chartMonthRecords,
                        `${chartMonth} ${chartYear}`
                      )
                    }
                  >
                    <Download size={15} /> <span>Download PDF</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {/* ── Attendance Report Controls ── */}
          <div className="book-filters book-filters-standalone">
            <div className="bf-top-row" style={{ gap: '8px', flexWrap: 'wrap' }}>
              <div className="bf-search-tool-group" style={{ gap: '6px', flexWrap: 'wrap' }}>
                <div className="search-box-unified" style={{ minWidth: '130px', maxWidth: '230px', flex: '1 1 140px' }}>
                  <Search className="search-icon" size={16} />
                  <input
                    type="text"
                    placeholder="Search staff..."
                    value={reportSearch}
                    onChange={(e) => setReportSearch(e.target.value)}
                    style={{ height: '40px' }}
                  />
                  {reportSearch && (
                    <button
                      type="button"
                      className="search-clear-btn"
                      onClick={() => setReportSearch('')}
                      title="Clear search"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>

                <div className="period-filter-bar" style={{ width: 'auto', gap: '6px', flexWrap: 'nowrap' }}>
                  <div className="period-select-wrapper period-date-wrapper" style={{ width: '146px', minWidth: '146px' }}>
                    <Calendar size={16} />
                    <input
                      type="date"
                      value={reportDate}
                      onChange={(e) => setReportDate(e.target.value)}
                      title="Filter by specific date"
                      aria-label="Filter report by date"
                    />
                  </div>
                  <button
                    type="button"
                    className={`period-quick-btn ${reportDate === getTodayLocalYMD() ? 'active' : ''}`}
                    onClick={() => setReportDate(getTodayLocalYMD())}
                    title="Show today's report"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    className={`period-quick-btn ${reportDate === '' ? 'active' : ''}`}
                    onClick={() => setReportDate('')}
                    title="Show all dates"
                  >
                    All
                  </button>
                  <button className="utility-icon-btn" onClick={fetchData} title="Refresh">
                    <RefreshCw size={16} className={loading ? 'spinner' : ''} />
                  </button>
                </div>
              </div>

              <div className="bf-action-btns" style={{ gap: '6px' }}>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleExportCSV}
                  style={{ height: '40px', padding: '0 12px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}
                >
                  <FileText size={15} /> <span>CSV</span>
                </button>
                <button
                  type="button"
                  className="add-btn"
                  onClick={handleDownloadPDF}
                  style={{ height: '40px', padding: '0 14px', fontSize: '0.82rem' }}
                >
                  <Download size={15} /> <span>Download PDF</span>
                </button>
              </div>
            </div>
          </div>

          {/* ── Report Summary KPIs ── */}
          <div className="book-summary" style={{ marginBottom: '16px' }}>
            <div className="summary-item">
              <label>Total Present ({reportPeriodLabel})</label>
              <h3 style={{ color: 'var(--success)' }}>{reportTotals.present} Days</h3>
              <UserCheck size={16} color="var(--success)" style={{ position: 'absolute', top: '16px', right: '16px', opacity: 0.25 }} />
            </div>
            <div className="summary-item">
              <label>Total Absent / Leave</label>
              <div className="attendance-kpi-pills">
                <span className="att-pill att-pill-absent">{reportTotals.absent} Absent</span>
                <span className="att-pill att-pill-leave">{reportTotals.leave} Leave</span>
              </div>
              <UserMinus size={16} color="var(--danger)" style={{ position: 'absolute', top: '16px', right: '16px', opacity: 0.25 }} />
            </div>
            <div className="summary-item">
              <label>Overall Attendance Rate</label>
              <h3 style={{ color: 'var(--accent)' }}>{reportTotals.avgRate}</h3>
              <BarChart2 size={16} color="var(--accent)" style={{ position: 'absolute', top: '16px', right: '16px', opacity: 0.25 }} />
            </div>
          </div>

          {reportSubTab === 'summary' ? (
            <DataTable
              columns={['EMPLOYEE', 'ROLE', 'PRESENT', 'ABSENT', 'LEAVE', 'TOTAL MARKED', 'ATTENDANCE %', 'REPORT']}
              data={reportSummaryRows}
              loading={loading}
              emptyMessage="No attendance records found for this period."
            />
          ) : (
            <DataTable
              columns={['DATE', 'EMPLOYEE', 'ROLE', 'STATUS']}
              data={reportLogRows}
              loading={loading}
              emptyMessage="No attendance logs found for this period."
            />
          )}
        </>
      )}
    </div>
  );
};

export default AttendanceBook;
