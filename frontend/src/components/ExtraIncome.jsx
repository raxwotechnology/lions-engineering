import React from 'react';
import DataTable from './DataTable';
import Modal from './Modal';
import { extraIncomeAPI, accountAPI } from '../services/api';
import { Download, Search, RefreshCw, PlusCircle, Wallet, Filter, FileText, Trash2 } from 'lucide-react';
import { generateGenericReportPDF } from '../utils/genericReportGenerator';
import Autocomplete from './Autocomplete';
import PeriodDateFilter from './PeriodDateFilter';
import { matchesDateFilter } from '../utils/periodFilter';
import '../styles/forms.css';
import '../styles/books.css';
import { confirmDialog, toast } from '../utils/feedback';
import { formatDateDMY } from '../utils/dateFormat';
import DateInputDMY from './DateInputDMY';

const ExtraIncomeForm = ({ onSubmit, onCancel, initialData, categories = [] }) => {
  const [formData, setFormData] = React.useState(initialData || { date: new Date().toISOString().split('T')[0], description: '', amount: '', category: '', note: '', paymentMethod: 'Cash', accountId: '' });
  const [accounts, setAccounts] = React.useState([]);

  React.useEffect(() => {
    fetchAccounts();
    if (initialData) {
      const formattedDate = initialData.date ? new Date(initialData.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
      setFormData({ ...initialData, date: formattedDate, paymentMethod: initialData.paymentMethod || 'Cash', accountId: initialData.accountId || '' });
    }
  }, [initialData]);

  const fetchAccounts = async () => {
    try {
      const res = await accountAPI.get();
      setAccounts(res.data || []);
    } catch (e) { console.error(e); }
  };
  
  return (
    <form className="hire-form" onSubmit={(e) => { e.preventDefault(); onSubmit(formData); }}>
      <div className="hire-form-scroll">
        <div className="form-section">
          <p className="form-section-title">Income Details</p>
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
            <input type="text" required placeholder="e.g. Spare parts sale" value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} />
          </div>
          <div className="form-group" style={{ marginTop: '16px' }}>
            <label>Customer (Optional)</label>
            <input type="text" placeholder="e.g. John Doe" value={formData.client || ''} onChange={e => setFormData({...formData, client: e.target.value})} />
          </div>
          <div className="form-grid-2" style={{ marginTop: '16px' }}>
            <div className="form-group">
              <label>Category</label>
              <Autocomplete 
                name="category"
                value={formData.category} 
                onChange={e => setFormData({...formData, category: e.target.value})} 
                options={categories}
                placeholder="e.g. Service, Sales" 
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
              <label>Target Bank Account *</label>
              <select required value={formData.accountId} onChange={e => setFormData({...formData, accountId: e.target.value})}>
                <option value="">Select Account</option>
                {accounts.map(acc => <option key={acc._id} value={acc._id}>{acc.accountName} (LKR {acc.balance.toLocaleString()})</option>)}
              </select>
            </div>
          )}
          <div className="form-group" style={{ marginTop: '16px' }}>
            <label>Notes</label>
            <textarea placeholder="Additional info..." value={formData.note} onChange={e => setFormData({...formData, note: e.target.value})} rows={3} />
          </div>
        </div>
      </div>

      <div className="hire-form-footer">
        <div className="total-display">
          <span>Income Amount</span>
          <strong>LKR {parseFloat(formData.amount || 0).toLocaleString()}</strong>
        </div>
        <div className="modal-actions">
          <button type="button" className="cancel-btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="add-btn">{initialData ? 'Update Income' : 'Add Income'}</button>
        </div>
      </div>
    </form>
  );
};

const ExtraIncome = () => {
  const userRole = localStorage.getItem('raxwo_user_role');
  const canManage = ['Admin', 'Manager'].includes(userRole);

  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [records, setRecords] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [editingRecord, setEditingRecord] = React.useState(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedCategory, setSelectedCategory] = React.useState('All');
  const [successMsg, setSuccessMsg] = React.useState('');
  const [selectedDate, setSelectedDate] = React.useState('');

  const columns = canManage 
    ? ['DATE', 'DESCRIPTION', 'CATEGORY', 'METHOD', 'AMOUNT (LKR)', 'ACTION']
    : ['DATE', 'DESCRIPTION', 'CATEGORY', 'METHOD', 'AMOUNT (LKR)'];

  React.useEffect(() => { fetchRecords(); }, []);

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const res = await extraIncomeAPI.get();
      const raw = Array.isArray(res.data) ? res.data : [];
      const formatted = raw.map(r => ({
        ...r,
        rawData: r,
        date_disp: formatDateDMY(r.date),
        amount_disp: (
          <span style={{ fontWeight: '600', color: '#059669' }}>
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
      const matchDate = matchesDateFilter(r.date || r.createdAt, selectedDate);
      const matchCat = selectedCategory === 'All' || r.category === selectedCategory;
      const matchSearch = !searchQuery || 
        (r.description || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (r.category || '').toLowerCase().includes(searchQuery.toLowerCase());
      return matchDate && matchCat && matchSearch;
    });
  }, [records, searchQuery, selectedCategory, selectedDate]);

  const categories = React.useMemo(() => {
    const cats = records.map(r => r.category).filter(Boolean);
    return [...new Set(cats)];
  }, [records]);

  const totalAmount = React.useMemo(() => {
    return filteredRecords.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
  }, [filteredRecords]);

  const handleAdd = async (data) => {
    try {
      if (editingRecord) {
        await extraIncomeAPI.update(editingRecord._id, data);
        setSuccessMsg('Income updated successfully!');
      } else {
        await extraIncomeAPI.create(data);
        setSuccessMsg('Income added successfully!');
      }
      fetchRecords();
      setIsModalOpen(false);
      setEditingRecord(null);
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err) {
      console.error(err);
      // ✅ FIX: failures were previously silent (console.error only), so
      // clicking "Add Income" appeared to do nothing when the save failed.
      const msg = err.response?.data?.message || 'Failed to save income record.';
      toast.error(msg);
    }
  };

  const handleEdit = (record) => {
    setEditingRecord(record.rawData || record);
    setIsModalOpen(true);
  };

  const handleDelete = async (id) => {
    const ok = await confirmDialog({
      title: 'Delete Income Record',
      message: 'Are you sure you want to delete this income record?',
      confirmText: 'Delete',
      type: 'danger',
    });
    if (ok) {
      try {
        await extraIncomeAPI.delete(id);
        setSuccessMsg('Record deleted');
        toast.success('Income record deleted.');
        fetchRecords();
        setTimeout(() => setSuccessMsg(''), 3000);
      } catch (err) {
        console.error(err);
        toast.error('Failed to delete income record.');
      }
    }
  };
  
  const handleExportPDF = () => {
    generateGenericReportPDF('Extra Income Report', ['DATE', 'DESCRIPTION', 'CATEGORY', 'METHOD', 'AMOUNT'], filteredRecords);
  };

  return (
    <div className="book-container">
      {/* ── Header ── */}
      <div className="book-header" style={{ marginBottom: '10px' }}>
        <div className="header-title">
          <h2>Extra Income</h2>
        </div>
        <p className="header-subtitle">Operational &amp; Other Revenue</p>
      </div>
      <div className="book-summary">
        <div className="summary-item">
          <label>EXTRA INCOME RECORDS</label>
          <h3>{filteredRecords.length}</h3>
        </div>
        <div className="summary-item" style={{ borderRight: 'none' }}>
          <label>TOTAL EXTRA INCOME</label>
          <h3 style={{ color: '#10B981' }}>LKR {totalAmount.toLocaleString()}</h3>
        </div>
      </div>

      <div className="book-filters">
        <div className="bf-top-row" style={{ gap: '8px' }}>
          <div className="bf-search-tool-group" style={{ gap: '6px', flexWrap: 'wrap' }}>
            <div className="search-box-unified" style={{ minWidth: '130px', flex: '1 1 150px' }}>
              <Search className="search-icon" size={16} />
              <input 
                type="text" 
                placeholder="Search description, category..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{ height: '40px' }}
              />
            </div>
            <select
              className="bf-tool-select"
              aria-label="Filter by Category"
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
              style={{ height: '40px', width: '134px', padding: '0 8px 0 12px' }}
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
          
          <div className="bf-action-btns" style={{ gap: '6px' }}>
            {canManage && (
              <button className="add-btn" onClick={() => { setEditingRecord(null); setIsModalOpen(true); }} style={{ height: '40px', padding: '0 14px', fontSize: '0.84rem' }}>
                <PlusCircle size={17} /> <span>Add Income</span>
              </button>
            )}
            <button className="utility-icon-btn" onClick={fetchRecords} title="Refresh">
              <RefreshCw size={17} className={loading ? 'spinner' : ''} />
            </button>
            <button className="utility-icon-btn" onClick={handleExportPDF} title="Download PDF">
              <Download size={17} />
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
            DESCRIPTION: r.description,
            CATEGORY: r.category || '—',
            METHOD: r.paymentMethod || 'Cash',
            'AMOUNT (LKR)': r.amount_disp,
            ACTION: r.action
          }))} 
          loading={loading} 
          emptyMessage="No income records found." 
        />
      </div>

      <Modal 
        isOpen={isModalOpen} 
        onClose={() => { setIsModalOpen(false); setEditingRecord(null); }} 
        title={editingRecord ? 'Edit Extra Income' : 'Add Extra Income'}
      >
        <ExtraIncomeForm 
          onSubmit={handleAdd} 
          onCancel={() => { setIsModalOpen(false); setEditingRecord(null); }} 
          initialData={editingRecord}
          categories={categories}
        />
      </Modal>
    </div>
  );
};

export default ExtraIncome;