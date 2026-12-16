import React, { useState, useEffect, useMemo } from 'react';
import DataTable from './DataTable';
import Modal from './Modal';
import SalaryForm from './SalaryForm';
import { salaryAPI, toolAPI, employeeAPI, bookingAPI, attendanceAPI, advanceAPI } from '../services/api';
import { generateGenericReportPDF } from '../utils/genericReportGenerator';
import { Download, Search, RefreshCw, Calendar, Users, Wallet, TrendingUp, ShieldCheck, AlertCircle, PlusCircle, FileText, Trash2, Filter, X } from 'lucide-react';
import { MONTHS, getYearOptions } from '../utils/periodFilter';
import '../styles/forms.css';
import '../styles/books.css';
import RecordDetails from './RecordDetails';
import SalaryGeneratorModal from './SalaryGeneratorModal';
import AdvanceForm from './AdvanceForm';
import { confirmDialog, toast } from '../utils/feedback';

const SalaryBook = () => {
  const userRole = localStorage.getItem('raxwo_user_role');
  const isDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const canManage = isDev || ['Admin', 'Manager'].includes(userRole);

  const [viewTab, setViewTab] = useState('salaries'); // 'salaries' | 'advances'
  const [roleFilter, setRoleFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [cycleFilter, setCycleFilter] = useState('All');
  const [targetMonth, setTargetMonth] = useState(new Date().toLocaleString('default', { month: 'long', year: 'numeric' }));

  const [employees, setEmployees] = useState([]);
  const [hires, setHires] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [dbSalaries, setDbSalaries] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [tools, setTools] = useState([]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);
  const [genModalOpen, setGenModalOpen] = useState(false);
  
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [editingItem, setEditingItem] = useState(null);

  useEffect(() => { fetchBaseData(); }, [targetMonth]);

  const fetchBaseData = async () => {
    setLoading(true);
    try {
      const [eRes, hRes, aRes, sRes, tRes, advRes] = await Promise.all([
        employeeAPI.get(), bookingAPI.get(), attendanceAPI.get(), salaryAPI.get(), toolAPI.get(), advanceAPI.get()
      ]);
      setEmployees((eRes.data || []).filter(e => e.status === 'Active'));
      setHires(hRes.data || []);
      setAttendance(aRes.data || []);
      setDbSalaries(sRes.data || []);
      setTools(tRes.data || []);
      setAdvances(advRes.data || []);
      setError(null);
    } catch (err) {
      console.error('RAXWO Payroll: Fetch failed', err);
      setError(`Connection issue: could not load payroll data.`);
    } finally {
      setLoading(false);
    }
  };

  const roleOptions = useMemo(() => {
    const baseRoles = ['Technician', 'Operator', 'Helper', 'Cashier', 'Manager', 'Mechanic', 'Admin', 'Other'];
    const dynamicRoles = employees.map(e => e.role).filter(Boolean);
    return [...new Set([...baseRoles, ...dynamicRoles])];
  }, [employees]);

  const processedSalaries = useMemo(() => {
    const parts = targetMonth.replace(',', '').split(' ');
    const tMonthIdx = MONTHS.findIndex(m => parts[0].toLowerCase().includes(m.toLowerCase()));
    const tYear = parseInt(parts[1], 10) || new Date().getFullYear();
    const q = searchQuery.toLowerCase().trim();

    const filteredEmployees = employees.filter(e => {
      if (roleFilter !== 'All' && e.role !== roleFilter) return false;
      if (cycleFilter !== 'All' && (e.salaryCategory || 'Monthly') !== cycleFilter) return false;
      if (q && !(e.name || '').toLowerCase().includes(q) && !(e.role || '').toLowerCase().includes(q)) return false;
      return true;
    });

    return filteredEmployees.reduce((acc, emp) => {
      const monthHires = hires.filter(h => {
        const d = new Date(h.pickupDate || h.date);
        return (d.getMonth() === tMonthIdx && d.getFullYear() === tYear) && (h.staffName?.trim() === emp.name.trim() || h.driverName?.trim() === emp.name.trim() || h.helperName?.trim() === emp.name.trim());
      });

      const empAtt = attendance.filter(a => {
        const d = new Date(a.date);
        return a.employee?.trim() === emp.name.trim() && a.status === 'Present' && d.getMonth() === tMonthIdx && d.getFullYear() === tYear;
      }).length;

      const basic = emp.basicSalary || 0;
      let hourlyEarnings = 0;
      let dailyAllowance = 0;
      let totalHours = 0;
      const hasJobMetrics = ['Technician', 'Operator', 'Staff'].includes(emp.role);

      if (hasJobMetrics) {
        totalHours = monthHires.reduce((sum, j) => sum + (parseFloat(j.workingHours) || 0), 0);
        hourlyEarnings = totalHours * (emp.hourlyRate || 0);
        dailyAllowance = Math.max(empAtt, new Set(monthHires.map(h => new Date(h.date).toDateString())).size) * 500;
      }

      const empAdvances = advances.filter(a => a.employee === emp.name && a.month === targetMonth).reduce((sum, a) => sum + (a.amount || 0), 0);
      const dbRecord = dbSalaries.find(s => s.employee === emp.name && s.month === targetMonth);
      const statusVal = dbRecord?.status || 'Pending';
      if (statusFilter !== 'All' && statusVal !== statusFilter) return acc;

      const netPay = (basic + hourlyEarnings + dailyAllowance) - empAdvances;

      acc.push({
        _id: dbRecord ? dbRecord._id : `live-${emp.name}`,
        month: targetMonth,
        EMPLOYEE: <strong style={{ color: 'var(--text-main)' }}>{emp.name}</strong>,
        ROLE: <span className="status-badge status-confirmed">{emp.role || 'Staff'}</span>,
        BASIC: <span style={{ fontWeight: 600 }}>LKR {basic.toLocaleString()}</span>,
        HOURLY: hasJobMetrics ? <span style={{ color: 'var(--accent)' }}>LKR {hourlyEarnings.toLocaleString()}</span> : '—',
        ALLOWANCE: hasJobMetrics ? <span style={{ color: 'var(--success)' }}>LKR {dailyAllowance.toLocaleString()}</span> : '—',
        HOURS: hasJobMetrics ? <span className="status-badge status-confirmed">{totalHours}h</span> : '—',
        'NET PAY': <strong style={{ color: 'var(--text-main)', fontSize: '1rem' }}>LKR {netPay.toLocaleString()}</strong>,
        STATUS: (
          <span className={`status-badge ${statusVal === 'Paid' ? 'status-completed' : 'status-active'}`}>
            {statusVal}
          </span>
        ),
        netPay_val: netPay,
        ACTION: canManage ? (
          <div className="table-actions" onClick={e => e.stopPropagation()}>
            <button className="action-icon-btn btn-details" onClick={() => handleEdit(dbRecord || { _id: `live-${emp.name}`, employee: emp.name, month: targetMonth, basic, hourlyEarnings, dailyAllowance, netPay })} title={dbRecord ? 'Edit Salary' : 'Finalize Salary'}>
               <FileText />
            </button>
          </div>
        ) : null
      });
      return acc;
    }, []);
  }, [employees, hires, attendance, dbSalaries, advances, targetMonth, roleFilter, searchQuery, statusFilter, cycleFilter, canManage]);

  const filteredAdvances = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return advances.filter(a => {
      if (a.month !== targetMonth) return false;
      if (q && !(a.employee || '').toLowerCase().includes(q) && !(a.remarks || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [advances, targetMonth, searchQuery]);

  const stats = useMemo(() => {
    const total = processedSalaries.reduce((sum, r) => sum + (r.netPay_val || 0), 0);
    return { total, count: processedSalaries.length };
  }, [processedSalaries]);

  const handleEdit = (item) => {
    setEditingItem(item);
    setIsModalOpen(true);
  };

  const handleExportPDF = () => {
    const cols = roleFilter === 'All'
      ? ['EMPLOYEE', 'ROLE', 'BASIC', 'HOURLY', 'ALLOWANCE', 'HOURS', 'NET PAY', 'STATUS']
      : ['EMPLOYEE', 'BASIC', 'HOURLY', 'ALLOWANCE', 'HOURS', 'NET PAY', 'STATUS'];
    generateGenericReportPDF(`Payroll Report - ${targetMonth}`, cols, processedSalaries);
  };

  const years = useMemo(() => getYearOptions(), []);
  const currentMonth = targetMonth.split(' ')[0];
  const currentYear = targetMonth.split(' ')[1];

  return (
    <div className="book-container">
      <div className="book-header">
        <div className="header-title">
          <p className="book-subtitle" style={{ margin: 0 }}>Payroll &amp; Wages</p>
          <h2 className="book-title">Staff Salary Book</h2>
        </div>
        
        <div className="book-header-actions">
          <div className="period-filter-bar" style={{ width: 'auto' }}>
            <div className="period-select-wrapper">
              <Calendar size={16} />
              <select
                aria-label="Payroll Month"
                value={currentMonth}
                onChange={e => setTargetMonth(`${e.target.value} ${currentYear}`)}
              >
                {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div className="period-select-wrapper">
              <Filter size={16} />
              <select
                aria-label="Payroll Year"
                value={currentYear}
                onChange={e => setTargetMonth(`${currentMonth} ${e.target.value}`)}
              >
                {years.map(y => <option key={y} value={String(y)}>{y}</option>)}
              </select>
            </div>
          </div>

          <button className="utility-icon-btn" onClick={handleExportPDF} title="Download Payroll Report">
            <Download size={18} />
          </button>
          <button className="utility-icon-btn" onClick={fetchBaseData} title="Refresh">
            <RefreshCw size={18} className={loading ? 'spinner' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div className="form-info-banner" style={{ background: 'var(--danger)', color: '#fff', border: 'none', marginBottom: '24px' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="form-info-banner" style={{ background: 'var(--success)', color: '#fff', border: 'none', marginBottom: '24px' }}>
          <ShieldCheck size={18} />
          <span>{success}</span>
        </div>
      )}

      <div className="book-summary" style={{ marginBottom: '16px' }}>
        <div className="summary-item">
          <label>Projected Payroll</label>
          <h3>LKR {stats.total.toLocaleString()}</h3>
          <TrendingUp size={16} color="var(--accent)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
        </div>
        <div className="summary-item">
          <label>{roleFilter === 'All' ? 'Active Staff (All Roles)' : `Active ${roleFilter}s`}</label>
          <h3 style={{ color: 'var(--success)' }}>{stats.count} {stats.count === 1 ? 'Member' : 'Members'}</h3>
          <Users size={16} color="var(--success)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
        </div>
        <div className="summary-item">
          <label>Monthly Advances</label>
          <h3 style={{ color: 'var(--warning)' }}>LKR {filteredAdvances.reduce((s, a) => s + a.amount, 0).toLocaleString()}</h3>
          <Wallet size={16} color="var(--warning)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
        </div>
      </div>

      <div className="book-filters book-filters-standalone">
        <div className="bf-top-row">
          <div className="bf-search-tool-group">
            <div className="search-box-unified">
              <Search className="search-icon" size={18} />
              <input
                type="text"
                placeholder={viewTab === 'advances' ? 'Search employee or remarks...' : 'Search employee or role...'}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {viewTab !== 'advances' && (
              <>
                <select
                  className="bf-tool-select"
                  aria-label="Filter by Role"
                  value={roleFilter}
                  onChange={e => setRoleFilter(e.target.value)}
                >
                  <option value="All">All Roles</option>
                  {roleOptions.map(role => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                </select>
                <select
                  className="bf-tool-select"
                  aria-label="Filter by Status"
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                >
                  <option value="All">All Status</option>
                  <option value="Paid">Paid</option>
                  <option value="Pending">Pending</option>
                </select>
                <select
                  className="bf-tool-select"
                  aria-label="Filter by Salary Cycle"
                  value={cycleFilter}
                  onChange={e => setCycleFilter(e.target.value)}
                >
                  <option value="All">All Cycles</option>
                  <option value="Monthly">Monthly</option>
                  <option value="Weekly">Weekly</option>
                  <option value="Day Payment">Day Payment</option>
                </select>
              </>
            )}
          </div>

          <div className="bf-action-btns">
            {(searchQuery || roleFilter !== 'All' || statusFilter !== 'All' || cycleFilter !== 'All') && (
              <button
                type="button"
                className="period-clear-btn"
                onClick={() => { setSearchQuery(''); setRoleFilter('All'); setStatusFilter('All'); setCycleFilter('All'); }}
              >
                Clear Filters
              </button>
            )}
            {viewTab === 'advances' && canManage && (
              <button className="add-btn" onClick={() => setAdvanceModalOpen(true)}>
                <PlusCircle size={18} /> <span>Record Advance</span>
              </button>
            )}
          </div>
        </div>

        <div className="bf-tabs-row">
          <div className="tab-switcher" style={{ margin: 0 }}>
            <button className={viewTab === 'salaries' ? 'active-tab' : ''} onClick={() => setViewTab('salaries')}>STAFF SALARIES</button>
            <button className={viewTab === 'advances' ? 'active-tab' : ''} onClick={() => setViewTab('advances')}>ADVANCES</button>
          </div>
        </div>
      </div>

      {viewTab !== 'advances' ? (
        <DataTable
          columns={roleFilter === 'All'
            ? ['EMPLOYEE', 'ROLE', 'BASIC', 'HOURLY', 'ALLOWANCE', 'HOURS', 'NET PAY', 'STATUS', 'ACTION']
            : ['EMPLOYEE', 'BASIC', 'HOURLY', 'ALLOWANCE', 'HOURS', 'NET PAY', 'STATUS', 'ACTION']}
          data={processedSalaries}
          loading={loading}
          onRowClick={(r) => { setSelectedRecord(r); setViewModalOpen(true); }}
          emptyMessage="No matching salary records found."
        />
      ) : (
        <DataTable
          columns={['DATE', 'EMPLOYEE', 'AMOUNT', 'REMARKS', 'ACTION']}
          data={filteredAdvances.map(a => ({
            ...a,
            DATE: new Date(a.date).toLocaleDateString(),
            EMPLOYEE: <strong style={{ color: 'var(--text-main)' }}>{a.employee}</strong>,
            AMOUNT: <strong style={{ color: 'var(--danger)' }}>LKR {(a.amount || 0).toLocaleString()}</strong>,
            REMARKS: a.remarks || '—',
            ACTION: (
              <div className="table-actions">
                <button className="action-icon-btn btn-delete" onClick={async () => {
                  const ok = await confirmDialog({
                    title: 'Delete Advance',
                    message: 'Are you sure you want to delete this salary advance record?',
                    confirmText: 'Delete',
                    type: 'danger',
                  });
                  if (ok) {
                    await advanceAPI.delete(a._id);
                    toast.success('Advance deleted successfully.');
                    fetchBaseData();
                  }
                }} title="Delete Advance">
                  <Trash2 />
                </button>
              </div>
            )
          }))}
          loading={loading}
          emptyMessage="No advance records found for this month."
        />
      )}

      <Modal isOpen={viewModalOpen} onClose={() => setViewModalOpen(false)} title="Payroll Transaction Details">
        <RecordDetails data={selectedRecord} type="salary" />
      </Modal>

      <Modal isOpen={advanceModalOpen} onClose={() => setAdvanceModalOpen(false)} title="Record Salary Advance">
        <AdvanceForm employees={employees} currentMonth={targetMonth} onSubmit={async (d) => { await advanceAPI.create(d); setAdvanceModalOpen(false); fetchBaseData(); toast.success('Advance recorded successfully!'); }} onCancel={() => setAdvanceModalOpen(false)} />
      </Modal>

      <Modal isOpen={isModalOpen} onClose={() => { setIsModalOpen(false); setEditingItem(null); }} title={editingItem?._id?.startsWith('live') ? 'Finalize Salary' : 'Edit Salary'}>
        <SalaryForm 
          onSubmit={async (d) => { 
            try {
              if (editingItem?._id?.startsWith('live')) {
                await salaryAPI.create(d);
                setSuccess('Salary finalized successfully!');
                toast.success('Salary finalized successfully!');
              } else {
                await salaryAPI.update(editingItem._id, d);
                setSuccess('Salary record updated!');
                toast.success('Salary record updated!');
              }
              setIsModalOpen(false); 
              fetchBaseData();
              setTimeout(() => setSuccess(null), 3000);
            } catch (err) {
              console.error(err);
              toast.error('Failed to save salary record: ' + (err.response?.data?.message || err.message));
            }
          }} 
          onCancel={() => setIsModalOpen(false)} 
          initialData={editingItem} 
        />
      </Modal>
    </div>
  );
};

export default SalaryBook;
