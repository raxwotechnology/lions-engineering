import React, { useState, useEffect, useMemo } from 'react';
import {
  TrendingUp, Wallet, ArrowDown,
  BarChart, RefreshCw, CheckCircle, Clock, Users,
  ShieldCheck, FileText, CreditCard, Bell, ChevronRight,
  Package, Wrench, FileBarChart, Calendar, Search, ChevronDown, ChevronUp, Filter
} from 'lucide-react';
import { bookingAPI, salaryAPI, toolAPI, expenseAPI, extraIncomeAPI } from '../services/api';
import Modal from './Modal';
import RecordDetails from './RecordDetails';
import { getOverdueBookings } from '../utils/overdueAlerts';
import { formatDateDMY } from '../utils/dateFormat';
import './Dashboard.css';

const pulseStyle = `
  @keyframes pulse-red {
    0% { transform: scale(1); opacity: 1; box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.4); }
    70% { transform: scale(1.1); opacity: 0.8; box-shadow: 0 0 0 10px rgba(239, 68, 68, 0); }
    100% { transform: scale(1); opacity: 1; box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
  }
  .pulse-icon {
    animation: pulse-red 2s infinite ease-in-out;
  }
`;

/* ── Helpers ── */
const fmt = (n) => `LKR ${Number(n || 0).toLocaleString()}`;

const getUrgencyColor = (date) => {
  if (!date) return 'var(--text-dim)';
  const targetDate = new Date(date);
  const today = new Date();
  const diffTime = targetDate - today;
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  if (diffDays <= 1) return 'var(--danger)';
  if (diffDays <= 3) return 'var(--warning)';
  return 'var(--accent)';
};

const isExpiringSoon = (date, daysThreshold = 7) => {
  if (!date) return false;
  const targetDate = new Date(date);
  const today = new Date();
  const diffTime = targetDate - today;
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays <= daysThreshold;
};

/* ── Reminder Card ── */
const ReminderCard = ({ r, onClick }) => {
  const isToday = r.daysLeft <= 0;
  const isTomorrow = r.daysLeft === 1;

  let urgencyColor = '#6366F1'; // default indigo
  let iconColor = '#6366F1';

  if (r.daysLeft <= 0) {
    urgencyColor = '#EF4444'; // red
    iconColor = '#EF4444';
  } else if (r.daysLeft <= 2) {
    urgencyColor = '#F59E0B'; // orange
    iconColor = '#F59E0B';
  }

  let badgeStyle = {
    background: 'rgba(99, 102, 241, 0.1)',
    color: '#6366F1',
    border: '1px solid rgba(99, 102, 241, 0.2)'
  };
  let badgeText = `${r.daysLeft}d`;

  if (r.daysLeft < 0) {
    badgeStyle = { background: '#EF4444', color: '#fff', border: 'none' };
    badgeText = `${Math.abs(r.daysLeft)}d OVERDUE`;
  } else if (isToday) {
    badgeStyle = { background: '#EF4444', color: '#fff', border: 'none' };
    badgeText = 'DUE TODAY';
  } else if (isTomorrow) {
    badgeStyle = { background: '#F59E0B', color: '#fff', border: 'none' };
    badgeText = 'TOMORROW';
  }

  return (
    <div
      className={`reminder-card ${onClick ? 'clickable' : ''}`}
      style={{ borderLeftColor: urgencyColor, cursor: onClick ? 'pointer' : 'default' }}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); } : undefined}
    >
      <div className="reminder-icon" style={{ color: iconColor }}>
        <r.icon size={22} strokeWidth={2.5} />
      </div>
      <div className="reminder-info">
        <div className="reminder-header">
          <span className="reminder-tool">{r.tool}</span>
          <span className="reminder-badge" style={badgeStyle}>{badgeText}</span>
        </div>
        <p className="reminder-type">{r.type}</p>
      </div>
    </div>
  );
};

/* ── Stat Card ── */
const StatCard = ({ title, value, subtext, icon: Icon, color, onClick }) => (
  <div className={`stat-card ${onClick ? 'clickable' : ''}`} onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default' }}>
    <div className="stat-icon" style={{ color }}>
      <Icon size={26} />
    </div>
    <div className="stat-info">
      <p className="stat-title">{title}</p>
      <h3 className="stat-value">{value}</h3>
      <p className="stat-subtext">{subtext}</p>
    </div>
  </div>
);

/* ── Dashboard Component ── */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const currentYear = new Date().getFullYear();
const YEARS = Array.from({ length: 5 }, (_, i) => currentYear - i);

const getColomboParts = (date) => {
  const tz = 'Asia/Colombo';
  const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long' }).format(date);
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric' }).format(date);
  const month = new Intl.DateTimeFormat('en-GB', { timeZone: tz, month: 'long' }).format(date);
  const year = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric' }).format(date);
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(date);
  const hourNum = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hour12: false }).format(date)
  );
  const greeting =
    hourNum < 12 ? 'Good morning' : hourNum < 17 ? 'Good afternoon' : 'Good evening';

  return {
    fullDateLine: `${weekday}, ${day} ${month} ${year}`,
    timeStr,
    day,
    monthYear: `${month} ${year}`,
    greeting
  };
};

const Dashboard = ({ role = 'User', name = 'Guest', setActiveTab, onOpenInvoices }) => {
  const currentRole = (role || '').toLowerCase();
  const isAdmin = currentRole === 'admin' || currentRole === 'manager';
  const isEmployee = currentRole === 'employee';
  const isStaff = isAdmin || isEmployee;
  const displayName = name && name !== 'null' ? name : 'Administrator';

  useEffect(() => {
    const styleTag = document.createElement('style');
    styleTag.innerHTML = pulseStyle;
    document.head.appendChild(styleTag);
    return () => document.head.removeChild(styleTag);
  }, []);

  const [data, setData] = useState({ bookings: [], salaries: [], tools: [], expenses: [], extraIncome: [] });
  const [insights, setInsights] = useState({ topTools: [], topCustomers: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastFetch, setLastFetch] = useState(null);

  const [selectedMonth, setSelectedMonth] = useState(MONTHS[new Date().getMonth()]);
  const [selectedYear, setSelectedYear] = useState(String(currentYear));

  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [viewType, setViewType] = useState('hire');
  const [alertsExpanded, setAlertsExpanded] = useState(false);
  const [alertFilter, setAlertFilter] = useState('all'); // 'all' | 'overdue' | 'dueSoon' | 'maintenance'
  const [alertSearch, setAlertSearch] = useState('');
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const colombo = useMemo(() => getColomboParts(now), [now]);

  const handleOpenDetail = (item, type) => {
    setSelectedRecord(item);
    setViewType(type);
    setViewModalOpen(true);
    // Hydrate full booking lazily (lite dashboard list omits base64 ID photos)
    if (type === 'booking' && item?._id && !item.customerIdFront && !item.customerIdBack) {
      bookingAPI.getById(item._id)
        .then((res) => {
          if (res?.data?._id === item._id) {
            setSelectedRecord(res.data);
          }
        })
        .catch(() => {});
    }
  };

  const fetchAll = async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      const results = await Promise.allSettled([
        bookingAPI.get('lite=1'),
        salaryAPI.get(),
        toolAPI.get(),
        expenseAPI.get(),
        extraIncomeAPI.get(),
        bookingAPI.getInsights()
      ]);

      const [bRes, sRes, tRes, exRes, eiRes, insRes] = results;
      const toArray = (settled, fallback) =>
        settled.status === 'fulfilled' && Array.isArray(settled.value?.data)
          ? settled.value.data
          : fallback;

      setData((prev) => ({
        bookings: toArray(bRes, prev.bookings),
        salaries: toArray(sRes, prev.salaries),
        tools: toArray(tRes, prev.tools),
        expenses: toArray(exRes, prev.expenses),
        extraIncome: toArray(eiRes, prev.extraIncome),
      }));

      if (insRes.status === 'fulfilled' && insRes.value?.data) {
        setInsights(insRes.value.data);
      }

      const labels = ['Bookings', 'Salaries', 'Tools', 'Expenses', 'Extra Income', 'Insights'];
      const failures = results
        .map((r, idx) => (r.status === 'rejected' ? { label: labels[idx], err: r.reason } : null))
        .filter(Boolean);

      if (failures.length > 0) {
        console.error('RAXWO Dashboard: Partial fetch failed', failures);
        const firstErr = failures[0].err;
        const msg = firstErr?.response?.data?.message || firstErr?.message || 'Request failed';
        setError(`Dashboard Sync Issue (${failures.map(f => f.label).join(', ')}): ${msg}`);
      } else {
        setLastFetch(new Date());
        setError(null);
      }
    } catch (err) {
      console.error('RAXWO Dashboard: Fetch failed', err);
      setError(`Dashboard Sync Issue: ${err.response?.data?.message || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, [name, role]);

  useEffect(() => {
    const onRefresh = () => fetchAll(true);
    window.addEventListener('raxwo_data_updated', onRefresh);
    window.addEventListener('raxwo_lease_updated', onRefresh);
    return () => {
      window.removeEventListener('raxwo_data_updated', onRefresh);
      window.removeEventListener('raxwo_lease_updated', onRefresh);
    };
  }, []);

  const filterByPeriod = (records, dateField = 'date') => {
    return records.filter(r => {
      const d = new Date(r[dateField] || r.createdAt);
      const yearMatch = d.getFullYear() === parseInt(selectedYear);
      const monthMatch = selectedMonth === 'All' || d.getMonth() === MONTHS.indexOf(selectedMonth);
      return yearMatch && monthMatch;
    });
  };

  const groupedReminders = useMemo(() => {
    if (!isAdmin) return { warranty: [], service: [], leasing: [] };
    const groups = { warranty: [], service: [], leasing: [] };
    const today = new Date();

    const getDaysLeft = (date) => {
      const d = new Date(date);
      const diff = d - today;
      return Math.ceil(diff / (1000 * 60 * 60 * 24));
    };

    data.tools.forEach(t => {
      if (isExpiringSoon(t.warrantyExpirationDate)) {
        groups.warranty.push({ tool: t.number, type: 'Warranty', date: t.warrantyExpirationDate, icon: ShieldCheck, daysLeft: getDaysLeft(t.warrantyExpirationDate), targetTab: 'compliance' });
      }
      if (isExpiringSoon(t.nextServiceDate)) {
        groups.service.push({ tool: t.number, type: 'Next Service', date: t.nextServiceDate, icon: Wrench, daysLeft: getDaysLeft(t.nextServiceDate), targetTab: 'compliance' });
      }
      if (t.hasLeasing && t.leaseDueDate) {
        const nextDue = new Date(today.getFullYear(), today.getMonth(), t.leaseDueDate);
        if (isExpiringSoon(nextDue)) {
          groups.leasing.push({ tool: t.number, type: 'Lease Due', date: nextDue, icon: CreditCard, amount: t.monthlyPremium, daysLeft: getDaysLeft(nextDue), targetTab: 'inventory' });
        }
      }
    });

    getOverdueBookings(data.bookings).forEach(b => {
      groups.leasing.push({
        tool: `${b.clientName || 'Customer'} (${b.overdueItemsSummary})`,
        type: 'Overdue Tool Return',
        date: b.returnDate,
        icon: Clock,
        daysLeft: -b.overdueDays,
        targetTab: 'invoices',
        invoiceSearch: b.invoiceNo || b.clientName || ''
      });
    });

    data.bookings.forEach(b => {
      if (['Active', 'Confirmed'].includes(b.status) && isExpiringSoon(b.returnDate, 2)) {
        const dLeft = getDaysLeft(b.returnDate);
        if (dLeft >= 0) {
          const itemLabel = (b.items && b.items.length > 0)
            ? b.items.map(it => it.toolNumber || it.model).filter(Boolean).join(', ')
            : (b.tool?.number || 'Rental Tool');
          groups.leasing.push({
            tool: `${b.clientName || 'Customer'} (${itemLabel})`,
            type: 'Return Due Soon',
            date: b.returnDate,
            icon: Clock,
            daysLeft: dLeft,
            targetTab: 'invoices',
            invoiceSearch: b.invoiceNo || b.clientName || ''
          });
        }
      }
    });

    return groups;
  }, [data.tools, data.bookings, isAdmin]);

  const allReminders = useMemo(
    () =>
      Object.values(groupedReminders)
        .flat()
        .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999)),
    [groupedReminders]
  );

  const hasAnyReminders = allReminders.length > 0;

  const alertCounts = useMemo(() => {
    const overdue = allReminders.filter((r) => r.daysLeft < 0).length;
    const dueSoon = allReminders.filter(
      (r) => r.daysLeft >= 0 && (r.type === 'Return Due Soon' || r.type === 'Overdue Tool Return')
    ).length;
    const maintenance = allReminders.filter(
      (r) => r.type !== 'Return Due Soon' && r.type !== 'Overdue Tool Return'
    ).length;
    return { overdue, dueSoon, maintenance };
  }, [allReminders]);

  const filteredModalReminders = useMemo(() => {
    const q = alertSearch.toLowerCase().trim();
    return allReminders.filter((r) => {
      if (alertFilter === 'overdue' && r.daysLeft >= 0) return false;
      if (
        alertFilter === 'dueSoon' &&
        !(r.daysLeft >= 0 && (r.type === 'Return Due Soon' || r.type === 'Overdue Tool Return'))
      ) {
        return false;
      }
      if (
        alertFilter === 'maintenance' &&
        (r.type === 'Return Due Soon' || r.type === 'Overdue Tool Return')
      ) {
        return false;
      }
      if (q) {
        const hay = `${r.tool || ''} ${r.type || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allReminders, alertFilter, alertSearch]);

  const handleAlertClick = (r) => {
    if (r.targetTab === 'invoices' && onOpenInvoices) {
      onOpenInvoices({ tab: 'Invoices', search: r.invoiceSearch || '' });
    } else if (r.targetTab && setActiveTab) {
      setActiveTab(r.targetTab);
    }
  };

  const stats = useMemo(() => {
    if (isStaff) {
      const fBookings = filterByPeriod(data.bookings, 'pickupDate');
      const fExtra = filterByPeriod(data.extraIncome, 'date');
      const fExpenses = filterByPeriod(data.expenses, 'date');
      const fSalaries = filterByPeriod(data.salaries, 'createdAt');
      const revenue = fBookings.reduce((s, r) => s + (parseFloat(r.totalAmount) || 0), 0) + fExtra.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
      const cost = fSalaries.reduce((s, r) => s + (parseFloat(r.netPay) || 0), 0) + fExpenses.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
      const profit = revenue - cost;
      const pending = fBookings.reduce((s, r) => s + (parseFloat(r.balanceAmount) || 0), 0);

      const baseStats = [
        { id: 1, title: 'Total Bookings', value: fBookings.length, subtext: 'Tool rentals', icon: Package, color: 'var(--accent)' },
        { id: 2, title: 'Tools in Use', value: fBookings.filter(b => b.status === 'Active').length, subtext: 'On-site', icon: Clock, color: 'var(--warning)' },
      ];

      if (isAdmin) {
        return [
          { id: 1, title: 'Total Revenue', value: fmt(revenue), subtext: `From ${fBookings.length} rentals`, icon: TrendingUp, color: 'var(--accent)', tab: 'reports' },
          { id: 2, title: 'Operational Cost', value: fmt(cost), subtext: 'Staff, Maint, Expenses', icon: ArrowDown, color: 'var(--danger)', tab: 'expenses' },
          { id: 3, title: 'Net Profit', value: fmt(profit), subtext: 'Estimated earnings', icon: BarChart, color: profit >= 0 ? 'var(--success)' : 'var(--danger)', tab: 'reports' },
          { id: 4, title: 'Pending Dues', value: fmt(pending), subtext: 'To be collected', icon: Clock, color: 'var(--warning)', tab: 'invoices' },
        ];
      }

      return baseStats;
    }

    const myBookings = data.bookings.filter(b => {
      const n = (name || '').trim().toLowerCase();
      return b.clientName?.trim().toLowerCase() === n;
    });
    return [
      { id: 1, title: 'My Total Rentals', value: myBookings.length, subtext: 'Lifetime total', icon: TrendingUp, color: 'var(--accent)' },
      { id: 2, title: 'Active Rentals', value: myBookings.filter(b => b.status === 'Active').length, subtext: 'Currently with me', icon: Clock, color: 'var(--warning)' },
      { id: 3, title: 'Returned Tools', value: myBookings.filter(b => b.status === 'Returned' || b.status === 'Completed').length, subtext: 'Successfully closed', icon: CheckCircle, color: 'var(--success)' },
    ];
  }, [data, isAdmin, isStaff, role, name, selectedMonth, selectedYear]);

  const recentActivity = useMemo(() => {
    const list = isStaff ? data.bookings : data.bookings.filter(b => (b.clientName || '').trim().toLowerCase() === (name || '').trim().toLowerCase());
    return [...list].sort((a, b) => {
      const dateA = new Date(b.pickupDate || b.createdAt || 0);
      const dateB = new Date(a.pickupDate || a.createdAt || 0);
      return dateA - dateB;
    }).slice(0, 5);
  }, [data.bookings, isAdmin, isStaff, role, name]);

  return (
    <div className="dashboard-container">
      <div className="dashboard-overview-topbar">
        <h2 className="dashboard-overview-title">Dashboard Overview</h2>
        <div className="dashboard-overview-actions">
          <button
            type="button"
            className="utility-icon-btn dashboard-sync-btn"
            onClick={() => fetchAll(false)}
            title="Sync Dashboard"
          >
            <RefreshCw size={18} className={loading ? 'spinner' : ''} />
          </button>
          <button
            type="button"
            className={`dashboard-filter-pill-btn ${showFilterBar ? 'is-active' : ''}`}
            onClick={() => setShowFilterBar((prev) => !prev)}
            aria-expanded={showFilterBar}
          >
            <Filter size={16} />
            <span>Filter</span>
          </button>
        </div>
      </div>

      {showFilterBar && (
        <div className="dashboard-filter-bar" style={{ marginBottom: 0 }}>
          <div className="dashboard-filter-group">
            <Calendar size={16} className="filter-calendar-icon" />
            <select
              value={selectedMonth}
              onChange={e => setSelectedMonth(e.target.value)}
              className="dashboard-select"
              aria-label="Filter by month"
            >
              <option value="All">All Months</option>
              {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <select
              value={selectedYear}
              onChange={e => setSelectedYear(e.target.value)}
              className="dashboard-select"
              aria-label="Filter by year"
            >
              {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>
      )}

      <div className="dashboard-welcome-card">
        <div className="welcome-left">
          <span className="welcome-date-line">{colombo.fullDateLine}</span>
          <h3 className="welcome-greeting">{colombo.greeting}, {displayName}</h3>
          <p className="welcome-subtitle">
            Here is what is happening across your tool rental &amp; sales center today.
          </p>
        </div>
        <div className="welcome-right">
          <div className="welcome-info-tile">
            <span className="welcome-tile-main">{colombo.timeStr}</span>
            <span className="welcome-tile-sub">GMT+05:30 • Asia/Colombo</span>
          </div>
          <div className="welcome-info-tile welcome-date-tile">
            <span className="welcome-tile-main">{colombo.day}</span>
            <span className="welcome-tile-sub">{colombo.monthYear}</span>
          </div>
        </div>
      </div>

      {isAdmin && hasAnyReminders && (
        <div className={`critical-alerts-section ${alertsExpanded ? 'is-expanded' : ''}`}>
          <button
            type="button"
            className="critical-alerts-header critical-alerts-toggle"
            onClick={() => setAlertsExpanded((prev) => !prev)}
            aria-expanded={alertsExpanded}
          >
            <span className="critical-alerts-title">
              <Bell size={20} className="pulse-icon" />
              <span>Maintenance &amp; Warranty Alerts</span>
            </span>
            <span className="critical-alerts-right">
              {alertCounts.overdue > 0 && (
                <span className="alerts-mini-chip is-danger">{alertCounts.overdue} Overdue</span>
              )}
              {alertCounts.dueSoon > 0 && (
                <span className="alerts-mini-chip is-warn">{alertCounts.dueSoon} Due Soon</span>
              )}
              <span className="pending-actions-badge">
                {allReminders.length} Alert{allReminders.length === 1 ? '' : 's'}
              </span>
              <span className="alerts-chevron-pill">
                {alertsExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </span>
            </span>
          </button>

          {alertsExpanded && (
            <div className="alerts-dropdown-panel">
              {allReminders.length > 2 && (
                <div className="alerts-dropdown-toolbar">
                  <div className="tab-switcher" style={{ margin: 0 }}>
                    <button
                      type="button"
                      className={alertFilter === 'all' ? 'active-tab' : ''}
                      onClick={() => setAlertFilter('all')}
                    >
                      All ({allReminders.length})
                    </button>
                    <button
                      type="button"
                      className={alertFilter === 'overdue' ? 'active-tab' : ''}
                      onClick={() => setAlertFilter('overdue')}
                    >
                      Overdue ({alertCounts.overdue})
                    </button>
                    <button
                      type="button"
                      className={alertFilter === 'dueSoon' ? 'active-tab' : ''}
                      onClick={() => setAlertFilter('dueSoon')}
                    >
                      Due Soon ({alertCounts.dueSoon})
                    </button>
                    <button
                      type="button"
                      className={alertFilter === 'maintenance' ? 'active-tab' : ''}
                      onClick={() => setAlertFilter('maintenance')}
                    >
                      Service / Lease ({alertCounts.maintenance})
                    </button>
                  </div>

                  <div className="search-box-unified" style={{ minWidth: '180px', maxWidth: '280px' }}>
                    <Search size={16} className="search-icon" />
                    <input
                      type="text"
                      placeholder="Search customer or tool..."
                      value={alertSearch}
                      onChange={(e) => setAlertSearch(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="reminders-grid alerts-dropdown-grid">
                {filteredModalReminders.length === 0 ? (
                  <p style={{ textAlign: 'center', color: 'var(--text-dim)', padding: '18px 0', margin: 0, fontSize: '0.86rem', gridColumn: '1 / -1' }}>
                    No matching alerts found.
                  </p>
                ) : (
                  filteredModalReminders.map((r, i) => (
                    <ReminderCard
                      key={`alert-${i}`}
                      r={r}
                      onClick={() => handleAlertClick(r)}
                    />
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {isAdmin && (
        <div className="quick-actions-grid">
          <button className="pill-action-btn btn-blue" onClick={() => setActiveTab('bookings')}>
            <div className="pill-icon-box"><Package size={22} /></div>
            <div className="pill-text-box">
              <span className="pill-title">New Rental</span>
              <span className="pill-subtitle">Create booking</span>
            </div>
          </button>
          <button className="pill-action-btn btn-emerald" onClick={() => setActiveTab('tool-reg')}>
            <div className="pill-icon-box"><Wrench size={22} /></div>
            <div className="pill-text-box">
              <span className="pill-title">Register Tool</span>
              <span className="pill-subtitle">Add inventory</span>
            </div>
          </button>
          <button className="pill-action-btn btn-indigo" onClick={() => setActiveTab('invoices')}>
            <div className="pill-icon-box"><FileText size={22} /></div>
            <div className="pill-text-box">
              <span className="pill-title">Billing Book</span>
              <span className="pill-subtitle">Invoices & payments</span>
            </div>
          </button>
          <button className="pill-action-btn btn-amber" onClick={() => setActiveTab('reports')}>
            <div className="pill-icon-box"><FileBarChart size={22} /></div>
            <div className="pill-text-box">
              <span className="pill-title">Financials</span>
              <span className="pill-subtitle">P&L reports</span>
            </div>
          </button>
        </div>
      )}

      {error && (
        <div className="form-info-banner" style={{ background: 'var(--danger-soft)', color: 'var(--danger)', border: '1px solid rgba(239, 68, 68, 0.2)', marginBottom: '24px' }}>
          <Bell size={18} />
          <span>{error}</span>
        </div>
      )}

      <div className="stats-grid">
        {stats.map(s => <StatCard key={s.id} {...s} onClick={s.tab ? () => setActiveTab(s.tab) : null} />)}
      </div>

      {isAdmin && (
        <div className="insights-row">
          <div className="insight-card">
            <div className="section-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Package size={20} style={{ color: 'var(--color-ops)' }} />
                Most Rented Tools
              </h3>
            </div>
            <div className="insight-list">
              {insights.topTools?.length > 0 ? insights.topTools.map((v, i) => (
                <div key={i} className="insight-item">
                  <div className="insight-rank">{i + 1}</div>
                  <div className="insight-info">
                    <span className="insight-name">{v.name}</span>
                    <span className="insight-sub">{v.count} Rentals · High Demand</span>
                  </div>
                  <div className="insight-value">
                    <span className="insight-main-val">{fmt(v.revenue)}</span>
                  </div>
                </div>
              )) : <p className="insight-sub" style={{ padding: '10px' }}>No tool usage data yet</p>}
            </div>
          </div>

          <div className="insight-card">
            <div className="section-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Users size={20} style={{ color: 'var(--color-fin)' }} />
                Top Customers
              </h3>
            </div>
            <div className="insight-list">
              {insights.topCustomers?.length > 0 ? insights.topCustomers.map((c, i) => (
                <div key={i} className="insight-item">
                  <div className="insight-rank" style={{ background: 'var(--color-fin-soft)', color: 'var(--color-fin)' }}>{i + 1}</div>
                  <div className="insight-info">
                    <span className="insight-name">{c.name}</span>
                    <span className="insight-sub">{c.count} Rentals · Recent: {c.latestTool || 'Equipment'}</span>
                  </div>
                  <div className="insight-value">
                    <span className="insight-main-val" style={{ color: 'var(--color-fin)' }}>{fmt(c.revenue)}</span>
                  </div>
                </div>
              )) : <p className="insight-sub" style={{ padding: '10px' }}>No customer data yet</p>}
            </div>
          </div>
        </div>
      )}

      <div className="recent-activity">
        <div className="section-header">
          <h3>Recent Rental Activity</h3>
          <button className="period-select" onClick={() => setActiveTab('bookings')}>View All Bookings</button>
        </div>
        {recentActivity.length > 0 ? (
          <div className="activity-list">
            {recentActivity.map((b, i) => {
              const toolLabel = (b.items && b.items.length > 0)
                ? b.items.map(it => it.tool?.name || it.tool?.number || it.toolName || it.name).filter(Boolean).join(', ')
                : (b.tool?.number || b.tool?.name || b.toolName || 'Rental Items');
              return (
                <div key={i} className="activity-item" onClick={() => handleOpenDetail(b, 'booking')}>
                  <div className={`activity-indicator ${b.status === 'Returned' || b.status === 'Completed' ? 'green' : 'blue'}`} />
                  <div className="activity-details">
                    <p>{b.clientName} · {toolLabel || 'Rental Order'}</p>
                    <span>{formatDateDMY(b.pickupDate)} — {formatDateDMY(b.returnDate)}</span>
                  </div>
                  <div className="activity-value">
                    {fmt(b.totalAmount)}
                    <ChevronRight size={16} style={{ marginLeft: '12px', opacity: 0.4 }} />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-dim)', background: 'var(--bg-main)', borderRadius: 'var(--r-md)', border: '1px solid var(--border-soft)' }}>
            <Clock size={40} style={{ marginBottom: '12px', opacity: 0.25 }} />
            <h4 style={{ color: 'var(--text-main)', marginBottom: '6px', fontWeight: 800 }}>No Activity Found</h4>
            <p style={{ fontSize: '0.85rem' }}>
              No records found for the selected period.
            </p>
          </div>
        )}
      </div>

      <Modal isOpen={viewModalOpen} onClose={() => setViewModalOpen(false)} title="Record Details">
        <RecordDetails data={selectedRecord} type={viewType} />
      </Modal>
    </div>
  );
};

export default Dashboard;
