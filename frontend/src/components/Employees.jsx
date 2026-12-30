import React from 'react';
import DataTable from './DataTable';
import Modal from './Modal';
import EmployeeForm from './EmployeeForm';
import { employeeAPI } from '../services/api';
import { generatePDFReport } from '../utils/reportGenerator';
import { Download, Search, UserPlus, RefreshCw, FileText, Trash2, PlusCircle } from 'lucide-react';
import '../styles/forms.css';
import '../styles/books.css';
import RecordDetails from './RecordDetails';
import { confirmDialog, toast } from '../utils/feedback';
import { formatDateDMY } from '../utils/dateFormat';

const Employees = () => {
  const isDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const userRole = localStorage.getItem('raxwo_user_role');
  const canManage = isDev || ['Admin', 'Manager'].includes(userRole);

  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [viewModalOpen, setViewModalOpen] = React.useState(false);
  const [selectedRecord, setSelectedRecord] = React.useState(null);
  const [records, setRecords] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(null);
  const [success, setSuccess] = React.useState(null);
  const [editingItem, setEditingItem] = React.useState(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState('All');
  const [statusFilter, setStatusFilter] = React.useState('All');

  const columns = ['NAME', 'NIC', 'ROLE', 'CONTACT', 'JOINED', 'STATUS', 'ACTION'];

  React.useEffect(() => {
    fetchRecords();
  }, []);

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const response = await employeeAPI.get();
      const raw = Array.isArray(response.data) ? response.data : [];
      
      const formatted = raw.map(item => {
        const joinedDisp = formatDateDMY(item.joinedDate);
        const statusVal = item.status || 'Active';
        return {
          ...item,
          rawData: item,
          joined: joinedDisp,
          status_text: statusVal,
          'NAME': item.name || '—',
          'NIC': item.nic || '—',
          'ROLE': item.role || '—',
          'CONTACT': item.contact || '—',
          'JOINED': joinedDisp,
          'STATUS': (
            <span className={`status-badge ${statusVal === 'Active' ? 'status-active' : 'status-inactive'}`}>
              {statusVal}
            </span>
          ),
          'ACTION': (
            <div className="table-actions" onClick={e => e.stopPropagation()}>
              <button
                className="action-icon-btn"
                style={{ background: '#ecfeff', color: '#0891b2', border: '1px solid #bae6fd' }}
                onClick={() => handleDownloadEmployeePDF(item)}
                title="Download Employee Report"
              >
                <Download size={15} />
              </button>
              {canManage && (
                <>
                  <button className="action-icon-btn btn-details" onClick={() => handleEdit(item)} title="Edit Employee">
                    <FileText />
                  </button>
                  <button className="action-icon-btn btn-delete" onClick={() => handleDelete(item._id)} title="Delete Employee">
                    <Trash2 />
                  </button>
                </>
              )}
            </div>
          )
        };
      });
      setRecords(formatted);
      setError(null);
    } catch (err) {
      console.error('Fetch Employees Error:', err);
      setError('Connection issue: could not load employee directory.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (data) => {
    try {
      if (editingItem) {
        await employeeAPI.update(editingItem._id, data);
        setSuccess('Employee updated successfully.');
      } else {
        await employeeAPI.create(data);
        setSuccess('New employee registered.');
      }
      fetchRecords();
      setIsModalOpen(false);
      setEditingItem(null);
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Error processing request.');
      setTimeout(() => setError(null), 5000);
    }
  };

  const handleEdit = (item) => {
    const target = item.rawData || item;
    setEditingItem(target);
    setIsModalOpen(true);
  };

  const handleDelete = async (id) => {
    const ok = await confirmDialog({
      title: 'Delete Employee',
      message: 'Are you sure you want to delete this employee? This action cannot be undone.',
      confirmText: 'Delete Employee',
      type: 'danger',
    });
    if (ok) {
      try {
        await employeeAPI.delete(id);
        setSuccess('Employee removed.');
        toast.success('Employee removed successfully.');
        fetchRecords();
        setTimeout(() => setSuccess(null), 3000);
      } catch (err) {
        setError('Error deleting record.');
        toast.error('Error deleting employee record.');
        setTimeout(() => setError(null), 5000);
      }
    }
  };

  const handleDownloadEmployeePDF = (emp) => {
    const raw = emp?.rawData || emp;
    if (!raw) return;
    const joinedDisp = formatDateDMY(raw.joinedDate);
    const rows = [
      ['Full Name', raw.name || '—'],
      ['NIC / Passport', raw.nic || '—'],
      ['Role / Designation', raw.role || '—'],
      ['Contact Number', raw.contact || '—'],
      ['Username', raw.username || '—'],
      ['Salary Category', raw.salaryCategory || 'Monthly'],
      ['Basic Salary', `LKR ${Number(raw.basicSalary || 0).toLocaleString()}`],
      ['Hourly Rate', `LKR ${Number(raw.hourlyRate || 0).toLocaleString()}`],
      ['Joined Date', joinedDisp],
      ['Current Status', raw.status || 'Active']
    ];
    generatePDFReport({
      title: `Staff Profile Report — ${raw.name || 'Employee'}`,
      columns: ['FIELD', 'DETAILS'],
      data: rows
    });
  };

  const handleExportPDF = () => {
    const exportColumns = ['NAME', 'NIC', 'ROLE', 'CONTACT', 'BASIC SALARY', 'JOINED', 'STATUS'];
    const exportData = filteredRecords.map(r => [
      r.name || '—',
      r.nic || '—',
      r.role || '—',
      r.contact || '—',
      `LKR ${Number(r.rawData?.basicSalary || r.basicSalary || 0).toLocaleString()}`,
      r.joined || '—',
      r.status_text || '—'
    ]);
    
    generatePDFReport({
      title: 'Employee Directory Report',
      columns: exportColumns,
      data: exportData,
      filename: `Employees_${new Date().toISOString().split('T')[0]}.pdf`
    });
  };

  const roleOptions = React.useMemo(() => {
    const baseRoles = ['Technician', 'Operator', 'Helper', 'Cashier', 'Mechanic', 'Manager', 'Admin', 'Other'];
    const dynamicRoles = records.map(r => r.role).filter(Boolean);
    return [...new Set([...baseRoles, ...dynamicRoles])];
  }, [records]);

  const filteredRecords = React.useMemo(() => {
    return records.filter(r => {
      const matchSearch = !searchQuery ||
        r.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.nic?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.contact?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.role?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchRole = roleFilter === 'All' || r.role === roleFilter;
      const matchStatus = statusFilter === 'All' || (r.status || 'Active') === statusFilter;
      return matchSearch && matchRole && matchStatus;
    });
  }, [records, searchQuery, roleFilter, statusFilter]);

  const stats = React.useMemo(() => {
    const total = records.length;
    const active = records.filter(r => (r.status || 'Active') === 'Active').length;
    return { total, active };
  }, [records]);

  return (
    <div className="book-container">
      {/* ── Header ── */}
      <div className="book-header" style={{ marginBottom: '10px' }}>
        <div className="header-title">
          <h2>Our Team</h2>
          <p className="header-subtitle" style={{ margin: '4px 0 0' }}>Staff Directory &amp; Roles</p>
        </div>
      </div>
      <div className="book-summary">
        <div className="summary-item">
          <label>TOTAL EMPLOYEES</label>
          <h3>{stats.total}</h3>
        </div>
        <div className="summary-item" style={{ borderRight: 'none' }}>
          <label>ACTIVE STAFF</label>
          <h3 style={{ color: '#10B981' }}>{stats.active}</h3>
        </div>
      </div>

      <div className="book-filters">
        <div className="bf-top-row">
          <div className="bf-search-tool-group">
            <div className="search-box-unified">
              <Search className="search-icon" size={18} />
              <input 
                type="text" 
                placeholder="Search employees..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>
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
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
          
          <div className="bf-action-btns">
            {canManage && (
              <button className="add-btn" onClick={() => { setEditingItem(null); setIsModalOpen(true); }}>
                <PlusCircle size={18} /> <span>Register Staff</span>
              </button>
            )}
            <button className="utility-icon-btn" onClick={fetchRecords} title="Refresh">
              <RefreshCw size={18} className={loading ? 'spinner' : ''} />
            </button>
            <button
              className="utility-icon-btn"
              onClick={handleExportPDF}
              title="Download Team Report PDF"
              style={{
                width: 'auto',
                padding: '0 14px',
                gap: '6px',
                fontWeight: 700,
                fontSize: '0.82rem',
                color: 'var(--accent)',
                borderColor: 'var(--accent-border)',
                background: 'var(--accent-soft)',
                whiteSpace: 'nowrap'
              }}
            >
              <Download size={16} /> <span>Download Report</span>
            </button>
          </div>
        </div>
      </div>

      {success && <div className="success-banner">{success}</div>}
      {error && <div className="error-banner">{error}</div>}

      <DataTable
        columns={columns}
        data={filteredRecords}
        loading={loading}
        onRowClick={(row) => { setSelectedRecord(row); setViewModalOpen(true); }}
        emptyMessage={loading ? 'Connecting to server...' : 'No employees found.'}
      />

      <Modal 
        isOpen={viewModalOpen} 
        onClose={() => setViewModalOpen(false)} 
        title="Employee Profile Details"
      >
        <RecordDetails data={selectedRecord} type="employee" />
        <div className="modal-footer" style={{ padding: '15px 24px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: '10px', background: 'var(--bg-main)' }}>
            {selectedRecord && (
              <button
                type="button"
                className="add-btn"
                onClick={() => handleDownloadEmployeePDF(selectedRecord)}
                style={{ height: '38px', padding: '0 16px', fontSize: '0.84rem' }}
              >
                <Download size={15} /> <span>Download Report</span>
              </button>
            )}
            <button className="secondary-btn" onClick={() => setViewModalOpen(false)}>Close</button>
        </div>
      </Modal>

      <Modal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setEditingItem(null); }}
        title={editingItem ? 'Edit Employee Record' : 'Register New Employee'}
      >
        <EmployeeForm
          onSubmit={handleSave}
          onCancel={() => { setIsModalOpen(false); setEditingItem(null); }}
          initialData={editingItem}
        />
      </Modal>
    </div>
  );
};

export default Employees;
