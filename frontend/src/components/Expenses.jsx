import React from 'react';
import DataTable from './DataTable';
import Modal from './Modal';
import { toolAPI, expenseAPI, accountAPI } from '../services/api';
import { Download, Search, RefreshCw, PlusCircle, TrendingDown, Filter, FileText, Trash2 } from 'lucide-react';
import { generateGenericReportPDF } from '../utils/genericReportGenerator';
import Autocomplete from './Autocomplete';
import PeriodDateFilter from './PeriodDateFilter';
import { matchesDateFilter } from '../utils/periodFilter';
import '../styles/forms.css';
import '../styles/books.css';
import { confirmDialog, toast } from '../utils/feedback';
import { formatDateDMY } from '../utils/dateFormat';
import DateInputDMY from './DateInputDMY';

const DEFAULT_EXPENSE_CATEGORIES = [
  'Repair & Maintenance',
  'Fuel / Energy',
  'Office Rent',
  'Utility (Water/Elec)',
  'Staff Welfare',
  'Marketing',
  'Other'
];

const ExpenseForm = ({ onSubmit, onCancel, initialData, tools = [], categories = [], saving = false }) => {
  const [formData, setFormData] = React.useState(initialData || { date: new Date().toISOString().split('T')[0], description: '', amount: '', category: '', toolNo: '', note: '', paymentMethod: 'Cash', accountId: '' });
  const [accounts, setAccounts] = React.useState([]);

  React.useEffect(() => {
    fetchAccounts();
    if (initialData) {
      const formattedDate = initialData.date ? new Date(initialData.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
      setFormData({ ...initialData, date: formattedDate, toolNo: initialData.toolNo || initialData.vehicleNumber || initialData.vehicle || '', paymentMethod: initialData.paymentMethod || 'Cash', accountId: initialData.accountId || '' });
    } else {
      setFormData({ date: new Date().toISOString().split('T')[0], description: '', amount: '', category: '', toolNo: '', note: '', paymentMethod: 'Cash', accountId: '' });
    }
  }, [initialData]);

  const fetchAccounts = async () => {
    try {
      const res = await accountAPI.get();
      setAccounts(res.data || []);
    } catch (e) { console.error(e); }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };
  
  const handleSubmit = (e) => {
    e.preventDefault();
    if (saving) return;
    const isBankAction = ['Bank Transfer', 'Cheque'].includes(formData.paymentMethod);
    const matchedTool = tools.find((t) => t.number === formData.toolNo);
    const cleaned = {
      ...formData,
      amount: Number(formData.amount) || 0,
      accountId: isBankAction && formData.accountId ? formData.accountId : null,
      ...(matchedTool?._id ? { toolId: matchedTool._id } : {})
    };
    onSubmit(cleaned);
  };
  
  return (
    <form className="hire-form" onSubmit={handleSubmit}>
      <div className="hire-form-scroll">
        <div className="form-section">
          <p className="form-section-title">Expense Details</p>
          <div className="form-grid-2">
            <div className="form-group">
              <label>Date *</label>
              <DateInputDMY required value={formData.date} onChange={e => setFormData({...formData, date: e.target.value})} />
            </div>
            <div className="form-group">
              <label>Amount (LKR) *</label>
              <input type="number" required placeholder="0.00" value={formData.amount} onChange={e => setFormData({...formData, amount: e.target.value})} />
            </div>
          </div>
          <div className="form-group" style={{ marginTop: '16px' }}>
            <label>Description *</label>
            <input type="text" required placeholder="e.g. Electricity bill, Repair cost" value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} />
          </div>
          <div className="form-grid-2" style={{ marginTop: '16px' }}>
            <div className="form-group">
              <label>Category *</label>
              <Autocomplete
                name="category"
                value={formData.category}
                onChange={e => setFormData({...formData, category: e.target.value})}
                options={categories.length > 0 ? categories : DEFAULT_EXPENSE_CATEGORIES}
                placeholder="e.g. Repair, Utility"
                required
              />
            </div>
            <div className="form-group">
              <label>Payment Method</label>
              <select value={formData.paymentMethod} onChange={e => setFormData({...formData, paymentMethod: e.target.value})}>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
          </div>
          {(formData.paymentMethod === 'Bank Transfer' || formData.paymentMethod === 'Cheque') && (
            <div className="form-group" style={{ marginTop: '16px' }}>
              <label>{formData.paymentMethod === 'Cheque' ? 'Source Bank Account *' : 'Paying Bank Account *'}</label>
              <select required value={formData.accountId} onChange={e => setFormData({...formData, accountId: e.target.value})}>
                <option value="">Select Account</option>
                {accounts.map(acc => <option key={acc._id} value={acc._id}>{acc.accountName} (LKR {acc.balance.toLocaleString()})</option>)}
              </select>
            </div>
          )}
          <div className="form-group" style={{ marginTop: '16px' }}>
            <label>Link to Tool (Optional)</label>
            <Autocomplete
              name="toolNo"
              value={formData.toolNo}
              onChange={handleChange}
              options={tools.map(v => v.number)}
              placeholder="Select tool ID"
            />
          </div>
          <div className="form-group" style={{ marginTop: '16px' }}>
            <label>Detailed Notes</label>
            <textarea placeholder="Any additional details..." value={formData.note} onChange={e => setFormData({...formData, note: e.target.value})} rows={3} />
          </div>
        </div>
      </div>

      <div className="hire-form-footer">
        <div className="total-display">
          <span>Expense Amount</span>
          <strong style={{ color: '#EF4444' }}>LKR {parseFloat(formData.amount || 0).toLocaleString()}</strong>
        </div>
        <div className="modal-actions">
          <button type="button" className="cancel-btn" onClick={onCancel} disabled={saving}>Cancel</button>
          <button type="submit" className="add-btn" style={{ background: '#EF4444' }} disabled={saving}>{saving ? 'Saving...' : (initialData ? 'Update Expense' : 'Add Expense')}</button>
        </div>
      </div>
    </form>
  );
};

const Expenses = () => {
  const userRole = localStorage.getItem('raxwo_user_role');
  const canManage = ['Admin', 'Manager'].includes(userRole);

  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [records, setRecords] = React.useState([]);
  const [tools, setTools] = React.useState([]);
  const [selectedTool, setSelectedTool] = React.useState(null);
  const [selectedCategory, setSelectedCategory] = React.useState('All');
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [editingRecord, setEditingRecord] = React.useState(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [successMsg, setSuccessMsg] = React.useState('');
  const [selectedDate, setSelectedDate] = React.useState('');

  const columns = canManage 
    ? ['DATE', 'TOOL', 'DESCRIPTION', 'CATEGORY', 'METHOD', 'AMOUNT (LKR)', 'ACTION']
    : ['DATE', 'TOOL', 'DESCRIPTION', 'CATEGORY', 'METHOD', 'AMOUNT (LKR)'];

  React.useEffect(() => { fetchRecords(); fetchTools(); }, []);

  const fetchTools = async () => {
    try {
      const res = await toolAPI.get();
      setTools(Array.isArray(res.data) ? res.data : []);
    } catch (e) { console.error(e); }
  };

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const res = await expenseAPI.get();
      const raw = Array.isArray(res.data) ? res.data : [];
      const formatted = raw.map(r => ({
        ...r,
        rawData: r,
        date_disp: formatDateDMY(r.date),
        amount_disp: (
          <span style={{ fontWeight: '600', color: '#EF4444' }}>
            {parseFloat(r.amount || 0).toLocaleString()}
          </span>
        ),
        action: canManage ? (
          <div className="table-actions" onClick={e => e.stopPropagation()}>
            <button className="action-icon-btn btn-details" onClick={() => handleEdit(r)} title="Edit Record">
              <FileText />
            </button>
            <button className="action-icon-btn btn-delete" onClick={() => handleDelete(r._id)} title="Delete Record">
              <Trash2 />
            </button>
          </div>
        ) : null
      }));
      setRecords(formatted);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const filteredRecords = React.useMemo(() => {
    return records.filter(r => {
      const v = r.toolNo || r.vehicleNumber || r.vehicle;
      const matchDate = matchesDateFilter(r.date || r.createdAt, selectedDate);
      const matchV = !selectedTool || v === selectedTool;
      const matchCat = selectedCategory === 'All' || r.category === selectedCategory;
      const matchS = !searchQuery || 
        (r.description || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (v || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (r.category || '').toLowerCase().includes(searchQuery.toLowerCase());
      return matchDate && matchV && matchCat && matchS;
    });
  }, [records, searchQuery, selectedTool, selectedCategory, selectedDate]);

  const categories = React.useMemo(() => {
    const cats = records.map(r => r.category).filter(Boolean);
    return [...new Set([...DEFAULT_EXPENSE_CATEGORIES, ...cats])];
  }, [records]);

  const totalAmount = React.useMemo(() => {
    return filteredRecords.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
  }, [filteredRecords]);

  const handleAdd = async (data) => {
    setSaving(true);
    try {
      if (editingRecord) {
        await expenseAPI.update(editingRecord._id, data);
        setSuccessMsg('Expense updated successfully!');
        toast.success('Expense updated successfully!');
      } else {
        await expenseAPI.create(data);
        setSuccessMsg('Expense added successfully!');
        toast.success('Expense added successfully!');
      }
      fetchRecords();
      setIsModalOpen(false);
      setEditingRecord(null);
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err) {
      console.error(err);
      toast.error('Failed to save expense: ' + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (record) => {
    setEditingRecord(record.rawData || record);
    setIsModalOpen(true);
  };

  const handleDelete = async (id) => {
    const ok = await confirmDialog({
      title: 'Delete Expense Record',
      message: 'Are you sure you want to delete this expense record?',
      confirmText: 'Delete',
      type: 'danger',
    });
    if (ok) {
      try {
        await expenseAPI.delete(id);
        setSuccessMsg('Record deleted');
        toast.success('Expense record deleted.');
        fetchRecords();
        setTimeout(() => setSuccessMsg(''), 3000);
      } catch (err) {
        console.error(err);
        toast.error('Failed to delete expense record.');
      }
    }
  };
  
  const handleExportPDF = () => {
    generateGenericReportPDF('Business Expense Report', ['DATE', 'TOOL', 'DESCRIPTION', 'CATEGORY', 'METHOD', 'AMOUNT'], filteredRecords);
  };

  return (
    <div className="book-container">
      {/* ── Header ── */}
      <div className="book-header" style={{ marginBottom: '10px' }}>
        <div className="header-title">
          <h2>Other Expenses</h2>
        </div>
        <p className="header-subtitle">Expense Tracking &amp; Operations</p>
      </div>
      <div className="book-summary">
        <div className="summary-item">
          <label>EXPENSE RECORDS</label>
          <h3>{filteredRecords.length}</h3>
        </div>
        <div className="summary-item" style={{ borderRight: 'none' }}>
          <label>TOTAL EXPENSES</label>
          <h3 style={{ color: '#EF4444' }}>LKR {totalAmount.toLocaleString()}</h3>
        </div>
      </div>

      <div className="book-filters">
        <div className="bf-top-row bf-expenses-single-row">
          <div className="bf-search-tool-group">
            <div className="search-box-unified">
              <Search className="search-icon" size={16} />
              <input 
                type="text" 
                placeholder="Search..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              className="bf-tool-select tool-select"
              aria-label="Filter by Tool"
              value={selectedTool || ''}
              onChange={e => setSelectedTool(e.target.value || null)}
            >
              <option value="">All Tools</option>
              {tools.map(t => (
                <option key={t._id || t.number} value={t.number}>
                  {t.number}{t.model ? ` - ${t.model}` : ''}
                </option>
              ))}
            </select>
            <select
              className="bf-tool-select category-select"
              aria-label="Filter by Category"
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
            >
              <option value="All">All Categories</option>
              {categories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <PeriodDateFilter
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
            />
          </div>
          
          <div className="bf-action-btns">
            {canManage && (
              <button className="add-btn" onClick={() => { setEditingRecord(null); setIsModalOpen(true); }}>
                <PlusCircle size={15} /> <span>Add Expense</span>
              </button>
            )}
            <button className="utility-icon-btn" onClick={fetchRecords} title="Refresh">
              <RefreshCw size={15} className={loading ? 'spinner' : ''} />
            </button>
            <button className="utility-icon-btn" onClick={handleExportPDF} title="Download PDF">
              <Download size={15} />
            </button>
          </div>
        </div>
      </div>
      
      {successMsg && <div className="success-banner" style={{ margin: '0 20px 20px' }}>{successMsg}</div>}
      
      <div className="compliance-card">
        <DataTable 
          columns={columns} 
          data={filteredRecords.map(r => ({
            ...r,
            DATE: r.date_disp,
            TOOL: r.toolNo || r.vehicleNumber || r.vehicle,
            DESCRIPTION: r.description,
            CATEGORY: r.category || '—',
            METHOD: r.paymentMethod || 'Cash',
            'AMOUNT (LKR)': r.amount_disp,
            ACTION: r.action
          }))} 
          loading={loading} 
          emptyMessage="No expense records found." 
        />
      </div>

      <Modal 
        isOpen={isModalOpen} 
        onClose={() => { setIsModalOpen(false); setEditingRecord(null); }} 
        title={editingRecord ? 'Edit Expense' : 'Add Expense'}
      >
        <ExpenseForm 
          onSubmit={handleAdd} 
          onCancel={() => { setIsModalOpen(false); setEditingRecord(null); }} 
          initialData={editingRecord}
          tools={tools}
          categories={categories}
          saving={saving}
        />
      </Modal>
    </div>
  );
};

export default Expenses;
