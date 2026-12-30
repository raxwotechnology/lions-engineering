import React, { useState, useEffect, useMemo } from 'react';
import DataTable from './DataTable';
import Modal from './Modal';
import { ownerToolUseAPI, toolAPI } from '../services/api';
import { confirmDialog, toast } from '../utils/feedback';
import { formatDateDMY } from '../utils/dateFormat';
import DateInputDMY from './DateInputDMY';
import {
  Briefcase,
  Package,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  CheckCircle,
  Clock,
  ShieldCheck
} from 'lucide-react';
import '../styles/books.css';
import '../styles/forms.css';

const OwnerToolUse = () => {
  const userRole = localStorage.getItem('raxwo_user_role');
  const isDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const canManage = isDev || ['Admin', 'Manager'].includes(userRole);

  const [records, setRecords] = useState([]);
  const [tools, setTools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  // Take Tool Modal
  const [takeModalOpen, setTakeModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    toolId: '',
    quantity: 1,
    takenBy: 'Owner',
    purpose: '',
    takenDate: new Date().toISOString().split('T')[0],
    expectedReturnDate: ''
  });

  // Return Tool Modal
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returningRecord, setReturningRecord] = useState(null);
  const [returnQuantity, setReturnQuantity] = useState(1);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [recRes, toolRes] = await Promise.allSettled([
        ownerToolUseAPI.get(),
        toolAPI.get()
      ]);

      if (toolRes.status === 'fulfilled') {
        setTools(Array.isArray(toolRes.value.data) ? toolRes.value.data : []);
      }
      if (recRes.status === 'fulfilled') {
        setRecords(Array.isArray(recRes.value.data) ? recRes.value.data : []);
      } else {
        const status = recRes.reason?.response?.status;
        if (status === 404) {
          toast.error('Backend server restart කරන්න (Owner Tool Use API not loaded yet).');
        } else {
          toast.error('Failed to load Owner Tool Use records.');
        }
      }
    } catch (err) {
      console.error('Failed to load owner tool use records:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const availableTools = useMemo(() => {
    const blocked = ['Maintenance', 'Repair', 'Maintaining', 'Under Repair', 'Sold'];
    return tools.filter((t) => (t.stock ?? 0) > 0 && !blocked.includes(t.status));
  }, [tools]);

  const selectedTool = useMemo(
    () => tools.find((t) => t._id === formData.toolId) || null,
    [tools, formData.toolId]
  );

  const openTakeModal = () => {
    setFormData({
      toolId: availableTools[0]?._id || '',
      quantity: 1,
      takenBy: 'Owner',
      purpose: '',
      takenDate: new Date().toISOString().split('T')[0],
      expectedReturnDate: ''
    });
    setTakeModalOpen(true);
  };

  const handleTakeSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!formData.toolId) {
      toast.warning('Please select a tool from stock.');
      return;
    }

    setSubmitting(true);
    try {
      await ownerToolUseAPI.create({
        ...formData,
        quantity: Number(formData.quantity) || 1
      });
      toast.success('Tool issued for owner personal use (stock updated, no financial impact).');
      setTakeModalOpen(false);
      fetchData();
    } catch (err) {
      if (err.response?.status === 404) {
        toast.error('Backend server restart කරන්න (Owner Tool Use API not loaded yet).');
      } else {
        toast.error(err.response?.data?.message || 'Failed to record owner tool use.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openReturnModal = (record) => {
    const remaining = Math.max(1, (record.quantity || 1) - (record.returnedQuantity || 0));
    setReturningRecord(record);
    setReturnQuantity(remaining);
    setReturnModalOpen(true);
  };

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    if (!returningRecord || submitting) return;
    setSubmitting(true);
    try {
      await ownerToolUseAPI.returnTool(returningRecord._id, {
        returnQuantity: Number(returnQuantity) || 1
      });
      toast.success('Tool returned to stock (no financial impact).');
      setReturnModalOpen(false);
      setReturningRecord(null);
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to return tool to stock.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (record) => {
    const remaining = Math.max(0, (record.quantity || 1) - (record.returnedQuantity || 0));
    const ok = await confirmDialog({
      title: 'Delete Owner Use Record',
      message: remaining > 0
        ? `Delete this entry for ${record.toolNumber}? ${remaining} unreturned unit(s) will be restored back to stock.`
        : `Delete this completed record for ${record.toolNumber}?`,
      confirmText: 'Delete',
      type: 'danger'
    });
    if (!ok) return;

    try {
      await ownerToolUseAPI.delete(record._id);
      toast.success('Record deleted.');
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete record.');
    }
  };

  const stats = useMemo(() => {
    const activeEntries = records.filter((r) => r.status !== 'Returned');
    const unitsOut = activeEntries.reduce(
      (sum, r) => sum + Math.max(0, (r.quantity || 1) - (r.returnedQuantity || 0)),
      0
    );
    const returnedEntries = records.filter((r) => r.status === 'Returned').length;
    return {
      activeCount: activeEntries.length,
      unitsOut,
      returnedEntries
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return records.filter((r) => {
      const matchStatus = statusFilter === 'All' || r.status === statusFilter;
      const matchSearch = !q ||
        (r.toolNumber || '').toLowerCase().includes(q) ||
        (r.toolModel || '').toLowerCase().includes(q) ||
        (r.takenBy || '').toLowerCase().includes(q) ||
        (r.purpose || '').toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [records, statusFilter, searchQuery]);

  const columns = ['TOOL', 'QTY OUT', 'RETURNED', 'TAKEN BY', 'PURPOSE / WORK', 'TAKEN DATE', 'STATUS', 'ACTION'];

  return (
    <div className="book-container">
      {/* ── Header ── */}
      <div className="book-header" style={{ marginBottom: '10px' }}>
        <div className="header-title">
          <h2>Owner Tool Use</h2>
        </div>
        <p className="header-subtitle">Internal Tool Checkouts</p>
      </div>
      {/* ── Summary KPI Cards ── */}
      <div className="book-summary">
        <div className="summary-item">
          <label>Active Owner Checkouts</label>
          <h3 style={{ color: 'var(--warning)' }}>{stats.activeCount}</h3>
          <Clock size={16} color="var(--warning)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.25 }} />
        </div>
        <div className="summary-item">
          <label>Units Currently Out</label>
          <h3 style={{ color: 'var(--accent)' }}>{stats.unitsOut}</h3>
          <Briefcase size={16} color="var(--accent)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.25 }} />
        </div>
        <div className="summary-item">
          <label>Returned to Stock</label>
          <h3 style={{ color: 'var(--success)' }}>{stats.returnedEntries}</h3>
          <CheckCircle size={16} color="var(--success)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.25 }} />
        </div>
      </div>

      {/* ── Info Notice ── */}
      <div
        className="form-info-banner"
        style={{
          marginBottom: '16px',
          background: 'var(--accent-soft)',
          color: 'var(--accent)',
          border: '1px solid var(--accent-border)'
        }}
      >
        <ShieldCheck size={18} />
        <span>
          <strong>Stock Only Mode:</strong> Tools taken here reduce inventory stock automatically and restore stock when returned — zero effect on Invoices, Payments, or Profit &amp; Loss reports.
        </span>
      </div>

      {/* ── Filters & Actions ── */}
      <div className="book-filters">
        <div className="bf-top-row">
          <div className="tab-switcher" style={{ margin: 0 }}>
            {['All', 'Taken', 'Partially Returned', 'Returned'].map((status) => (
              <button
                key={status}
                className={statusFilter === status ? 'active-tab' : ''}
                onClick={() => setStatusFilter(status)}
              >
                {status}
              </button>
            ))}
          </div>

          <div className="search-box-unified">
            <Search className="search-icon" size={18} />
            <input
              type="text"
              placeholder="Search by tool ID, model, purpose..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="bf-action-btns" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button className="add-btn" onClick={openTakeModal}>
              <PlusCircle size={18} /> <span>Take Tool (Owner)</span>
            </button>
            <button className="utility-icon-btn" onClick={fetchData} title="Refresh">
              <RefreshCw size={18} className={loading ? 'spinner' : ''} />
            </button>
          </div>
        </div>
      </div>

      {/* ── Records Table ── */}
      <div className="compliance-card">
        <DataTable
          columns={columns}
          loading={loading}
          emptyMessage={loading ? 'Loading records...' : 'No owner tool use records yet.'}
          data={filteredRecords.map((r) => {
            const remaining = Math.max(0, (r.quantity || 1) - (r.returnedQuantity || 0));
            return {
              ...r,
              TOOL: (
                <div className="tool-single-pill">
                  <Package size={13} className="tool-pill-icon" />
                  <span className="tool-pill-number">{r.toolNumber || r.tool?.number || '—'}</span>
                  {(r.toolModel || r.tool?.model) && (
                    <span className="tool-pill-model">{r.toolModel || r.tool?.model}</span>
                  )}
                </div>
              ),
              'QTY OUT': <strong>{r.quantity || 1}</strong>,
              'RETURNED': `${r.returnedQuantity || 0} / ${r.quantity || 1}`,
              'TAKEN BY': <strong>{r.takenBy || 'Owner'}</strong>,
              'PURPOSE / WORK': r.purpose || 'Personal business work',
              'TAKEN DATE': formatDateDMY(r.takenDate),
              STATUS: (
                <span
                  className={`status-badge ${
                    r.status === 'Returned'
                      ? 'status-completed'
                      : r.status === 'Partially Returned'
                        ? 'status-active'
                        : 'status-confirmed'
                  }`}
                >
                  {r.status}
                </span>
              ),
              ACTION: (
                <div className="table-actions" onClick={(e) => e.stopPropagation()}>
                  {remaining > 0 && (
                    <button
                      type="button"
                      className="action-icon-btn btn-return"
                      onClick={() => openReturnModal(r)}
                      title="Return to Stock"
                    >
                      <RotateCcw size={16} />
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      className="action-icon-btn btn-delete"
                      onClick={() => handleDelete(r)}
                      title="Delete Record"
                    >
                      <Trash2 />
                    </button>
                  )}
                </div>
              )
            };
          })}
        />
      </div>

      {/* ── Take Tool Modal ── */}
      <Modal
        isOpen={takeModalOpen}
        onClose={() => setTakeModalOpen(false)}
        title="Take Tool — Owner Personal Use"
      >
        <form className="hire-form" onSubmit={handleTakeSubmit}>
          <div className="hire-form-scroll">
            <div className="form-section">
              <p className="form-section-title">Tool Selection (Stock Only)</p>
              <div className="form-grid-2">
                <div className="form-group">
                  <label>Select Tool *</label>
                  <select
                    value={formData.toolId}
                    onChange={(e) => setFormData((prev) => ({ ...prev, toolId: e.target.value, quantity: 1 }))}
                    required
                  >
                    {availableTools.length === 0 ? (
                      <option value="">No tools in stock</option>
                    ) : (
                      availableTools.map((t) => (
                        <option key={t._id} value={t._id}>
                          {t.number} — {t.model || t.category || 'Tool'} (Stock: {t.stock ?? 1})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="form-group">
                  <label>
                    Quantity * {selectedTool ? `(Max: ${selectedTool.stock ?? 1})` : ''}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={selectedTool?.stock ?? 1}
                    value={formData.quantity}
                    onChange={(e) => setFormData((prev) => ({ ...prev, quantity: e.target.value }))}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="form-section">
              <p className="form-section-title">Personal Work Details</p>
              <div className="form-grid-2">
                <div className="form-group">
                  <label>Taken By</label>
                  <input
                    type="text"
                    value={formData.takenBy}
                    onChange={(e) => setFormData((prev) => ({ ...prev, takenBy: e.target.value }))}
                    placeholder="e.g. Owner / Personal Site"
                  />
                </div>
                <div className="form-group">
                  <label>Taken Date</label>
                  <DateInputDMY
                    value={formData.takenDate}
                    onChange={(e) => setFormData((prev) => ({ ...prev, takenDate: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="form-grid-2" style={{ marginTop: '14px' }}>
                <div className="form-group">
                  <label>Expected Return Date (Optional)</label>
                  <DateInputDMY
                    value={formData.expectedReturnDate}
                    onChange={(e) => setFormData((prev) => ({ ...prev, expectedReturnDate: e.target.value }))}
                  />
                </div>
                <div className="form-group">
                  <label>Purpose / Project Note</label>
                  <input
                    type="text"
                    value={formData.purpose}
                    onChange={(e) => setFormData((prev) => ({ ...prev, purpose: e.target.value }))}
                    placeholder="e.g. Owner personal site work"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="hire-form-footer">
            <div className="total-display">
              <span>Financial Impact</span>
              <strong>LKR 0 (Stock Only)</strong>
            </div>
            <div className="modal-actions">
              <button type="button" className="cancel-btn" onClick={() => setTakeModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="submit-btn" disabled={submitting || availableTools.length === 0}>
                {submitting ? 'Saving...' : 'Confirm & Deduct Stock'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* ── Return Tool Modal ── */}
      <Modal
        isOpen={returnModalOpen}
        onClose={() => { setReturnModalOpen(false); setReturningRecord(null); }}
        title="Return Owner Tool to Stock"
      >
        {returningRecord && (
          <form className="hire-form" onSubmit={handleReturnSubmit}>
            <div className="hire-form-scroll">
              <div className="form-section">
                <p className="form-section-title">Return Details</p>
                <div className="form-grid-2">
                  <div className="form-group">
                    <label>Tool</label>
                    <input
                      type="text"
                      value={`${returningRecord.toolNumber} ${returningRecord.toolModel ? `— ${returningRecord.toolModel}` : ''}`}
                      disabled
                    />
                  </div>
                  <div className="form-group">
                    <label>
                      Return Quantity (Remaining: {Math.max(0, (returningRecord.quantity || 1) - (returningRecord.returnedQuantity || 0))})
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={Math.max(1, (returningRecord.quantity || 1) - (returningRecord.returnedQuantity || 0))}
                      value={returnQuantity}
                      onChange={(e) => setReturnQuantity(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="hire-form-footer">
              <div className="total-display">
                <span>Action</span>
                <strong>Restore Stock Only</strong>
              </div>
              <div className="modal-actions">
                <button type="button" className="cancel-btn" onClick={() => { setReturnModalOpen(false); setReturningRecord(null); }}>
                  Cancel
                </button>
                <button type="submit" className="submit-btn" disabled={submitting}>
                  {submitting ? 'Returning...' : 'Return to Stock'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

export default OwnerToolUse;
