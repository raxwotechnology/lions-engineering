import React, { useState, useEffect, useMemo } from 'react';
import DataTable from './DataTable';
import Modal from './Modal';
import { toolAPI, markLeasePayment } from '../services/api';
import { generatePDFReport } from '../utils/reportGenerator';
import { Download, Search, RefreshCw, PlusCircle, CheckCircle, XCircle, CreditCard, ChevronRight, Wrench, Info, AlertCircle, Package, Trash2, FileText, Plus, Eye, Users } from 'lucide-react';
import '../styles/forms.css';
import '../styles/books.css';
import RecordDetails from './RecordDetails';
import ToolForm from './ToolForm';
import { confirmDialog, toast } from '../utils/feedback';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const LeasingBook = ({ tools, onPaymentToggle }) => {
  const now = new Date();
  const [selYear, setSelYear] = useState(now.getFullYear());
  const leasingTools = tools.filter(t => t.rawData?.hasLeasing);

  if (leasingTools.length === 0) {
    return (
      <div style={{ padding: '60px', textAlign: 'center', color: 'var(--text-dim)' }}>
        <CreditCard size={64} style={{ opacity: 0.1, marginBottom: '20px' }} />
        <p style={{ fontSize: '1.1rem', fontWeight: 700 }}>No active leases found in the inventory.</p>
      </div>
    );
  }

  return (
    <div className="compliance-content">
      <div className="book-filters" style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <CreditCard size={24} color="var(--accent)" />
          <h3 style={{ margin: 0, fontWeight: 800 }}>Leasing Management</h3>
        </div>
        <div className="filter-actions">
          <select value={selYear} onChange={e => setSelYear(Number(e.target.value))}>
            {Array.from({ length: 5 }, (_, i) => now.getFullYear() - i).map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {leasingTools.map(t => {
          const rd = t.rawData || {};
          const payments = rd.leasePayments || [];
          return (
            <div key={t._id} className="stat-card" style={{ display: 'block', padding: 0 }}>
              <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--accent-soft)' }}>
                <div>
                  <p style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main)' }}>{rd.number}</p>
                  <p style={{ margin: 0, fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent)' }}>{rd.leasingCompany || 'Corporate Leasing'} · LKR {parseFloat(rd.monthlyPremium || 0).toLocaleString()}/mo</p>
                </div>
                <span className="status-badge status-confirmed">Due Day: {rd.leaseDueDate || '—'}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(80px, 1fr))', gap: '8px', padding: '16px' }}>
                {MONTHS.map((m, idx) => {
                  const month = idx + 1;
                  const isPaid = (payments.find(lp => lp.year === selYear && lp.month === month))?.paid || false;
                  const isFuture = selYear === now.getFullYear() && month > (now.getMonth() + 1);
                  return (
                    <button key={m} disabled={isFuture} onClick={() => onPaymentToggle(rd._id, selYear, month, !isPaid)}
                      className={`nav-item ${isPaid ? 'active' : ''}`}
                      style={{
                        padding: '12px 8px', borderRadius: '12px', justifyContent: 'center', flexDirection: 'column', height: 'auto', gap: '4px',
                        background: isFuture ? 'transparent' : isPaid ? 'var(--success)' : 'var(--danger)',
                        color: isFuture ? 'var(--text-dim)' : '#fff',
                        opacity: isFuture ? 0.3 : 1, border: 'none', boxShadow: 'none'
                      }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 800 }}>{m}</span>
                      {isPaid ? <CheckCircle size={14} /> : <XCircle size={14} />}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const Tools = () => {
  const userRole = localStorage.getItem('raxwo_user_role');
  const canManage = ['Admin', 'Manager'].includes(userRole);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [holdersModalTool, setHoldersModalTool] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [toolRecords, setToolRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('inventory');

  const columns = ['TOOL ID / SERIAL', 'MODEL', 'CATEGORY', 'DAILY RATE', 'QUANTITY', 'CURRENTLY WITH', 'STATUS', 'ACTION'];

  useEffect(() => { fetchTools(); }, []);

  const handleDelete = async (id) => {
    const ok = await confirmDialog({
      title: 'Delete Tool',
      message: 'Are you sure you want to delete this tool? This will permanently remove all its history.',
      confirmText: 'Delete Tool',
      type: 'danger',
    });
    if (ok) {
      try {
        await toolAPI.delete(id);
        toast.success('Tool deleted successfully.');
        fetchTools();
      } catch (err) {
        toast.error('Failed to delete tool.');
      }
    }
  };

  const handleStatusChange = async (id, newStatus) => {
    try {
      await toolAPI.update(id, { status: newStatus });
      toast.success(`Tool status updated to ${newStatus}`);
      fetchTools();
    } catch (err) {
      toast.error('Failed to update tool status.');
    }
  };

  const fetchTools = async () => {
    setLoading(true);
    try {
      const res = await toolAPI.get();
      const raw = Array.isArray(res.data) ? res.data : [];
      const formatted = raw.map(t => ({
        ...t,
        rawData: t,
        'TOOL ID / SERIAL': <strong style={{ color: 'var(--text-main)' }}>{t.number || '—'}</strong>,
        'MODEL': t.model || '—',
        'CATEGORY': <span className="status-badge status-confirmed" style={{ background: 'var(--bg-side)', color: 'var(--text-main)' }}>{t.category}</span>,
        'DAILY RATE': <strong style={{ color: 'var(--accent)' }}>LKR {(t.dailyRate || 0).toLocaleString()}</strong>,
        'QUANTITY': (
          <span className="status-badge status-confirmed" style={{ background: 'var(--bg-side)', color: 'var(--text-main)', fontWeight: 800 }}>
            {t.stock ?? 1}
          </span>
        ),
        'CURRENTLY WITH': Array.isArray(t.activeHolders) && t.activeHolders.length > 0 ? (
          <button
            type="button"
            className="booking-btn-view"
            onClick={(e) => {
              e.stopPropagation();
              setHoldersModalTool(t);
            }}
            title="View customers / owner holding this tool"
            style={{ padding: '5px 12px', fontSize: '0.78rem' }}
          >
            <Eye size={14} />
            <span>View ({t.activeHolders.length})</span>
          </button>
        ) : (
          <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>In Warehouse</span>
        ),
        'STATUS': (
          <select
            value={t.status || 'Available'}
            onChange={e => handleStatusChange(t._id, e.target.value)}
            onClick={e => e.stopPropagation()}
            style={{
              border: 'none',
              borderRadius: '8px',
              padding: '5px 10px',
              fontWeight: 700,
              fontSize: '0.78rem',
              cursor: 'pointer',
              background: t.status === 'Available' ? 'var(--success-soft)' : t.status === 'Booked' ? 'var(--accent-soft)' : t.status === 'Maintaining' ? '#fef9c3' : '#fee2e2',
              color: t.status === 'Available' ? 'var(--success)' : t.status === 'Booked' ? 'var(--accent)' : t.status === 'Maintaining' ? '#a16207' : 'var(--danger)'
            }}
          >
            <option value="Available">Available</option>
            <option value="Booked">Booked</option>
            <option value="Maintaining">Maintaining</option>
            <option value="Under Repair">Under Repair</option>
            <option value="Unavailable">Unavailable</option>
          </select>
        ),
        'ACTION': (
          <div className="table-actions" onClick={e => e.stopPropagation()}>
            <button className="action-icon-btn btn-details" onClick={() => { setSelectedRecord(t); setIsModalOpen(true); }} title="Edit Tool">
              <FileText />
            </button>
            {canManage && (
              <button className="action-icon-btn btn-delete" onClick={() => handleDelete(t._id)} title="Delete Tool">
                <Trash2 />
              </button>
            )}
          </div>
        )
      }));
      setToolRecords(formatted);
    } catch (err) { console.error('Tools: Fetch failed', err); }
    finally { setLoading(false); }
  };

  const filteredRecords = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return toolRecords.filter(r => !searchQuery || 
      (r.rawData?.number || '').toLowerCase().includes(q) || 
      (r.rawData?.model || '').toLowerCase().includes(q) ||
      (r.rawData?.category || '').toLowerCase().includes(q)
    );
  }, [toolRecords, searchQuery]);

  const handleExportPDF = () => {
    const exportColumns = ['ID', 'MODEL', 'CATEGORY', 'DAILY RATE', 'QUANTITY', 'STATUS'];
    const exportData = filteredRecords.map(t => [
      t.rawData.number,
      t.rawData.model,
      t.rawData.category,
      t.rawData.dailyRate,
      t.rawData.stock ?? 1,
      t.rawData.status
    ]);
    generatePDFReport({ title: 'Tool Inventory Report', columns: exportColumns, data: exportData, filename: `Inventory_Report.pdf` });
  };

  return (
    <div className="book-container">
      {/* ── Top Summary Stats ── */}
      <div className="book-summary">
        <div className="summary-item">
          <label>Total Quantity</label>
          <h3>{toolRecords.reduce((s, t) => s + (t.rawData?.stock || 0), 0)}</h3>
          <Package size={20} color="var(--color-ops)" style={{ position: 'absolute', top: '18px', right: '18px', opacity: 0.25 }} />
        </div>
        <div className="summary-item">
          <label>Currently Booked</label>
          <h3 style={{ color: 'var(--warning)' }}>{toolRecords.filter(t => t.rawData?.status === 'Booked').length}</h3>
          <AlertCircle size={20} color="var(--warning)" style={{ position: 'absolute', top: '18px', right: '18px', opacity: 0.25 }} />
        </div>
        <div className="summary-item">
          <label>Available Now</label>
          <h3 style={{ color: 'var(--success)' }}>{toolRecords.reduce((s, t) => s + (t.rawData?.status === 'Available' ? (t.rawData?.stock || 1) : 0), 0)}</h3>
          <CheckCircle size={20} color="var(--success)" style={{ position: 'absolute', top: '18px', right: '18px', opacity: 0.25 }} />
        </div>
      </div>

      {/* ── Unified Controls & Filters Bar ── */}
      <div className="book-filters">
        <div className="bf-top-row">
          <div className="tab-switcher" style={{ margin: 0 }}>
            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className={activeTab === 'inventory' ? 'active-tab' : ''}
            >
              Tool List
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('leasing')}
              className={activeTab === 'leasing' ? 'active-tab' : ''}
            >
              Leasing Book
            </button>
          </div>

          <div className="search-box-unified" style={{ minWidth: '260px' }}>
            <Search className="search-icon" size={18} />
            <input
              type="text"
              placeholder="Search inventory by ID, Model, Category..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="bf-action-btns">
            <button className="utility-icon-btn" onClick={fetchTools} title="Refresh Data">
              <RefreshCw size={18} className={loading ? 'spinner' : ''} />
            </button>
            <button className="utility-icon-btn" onClick={handleExportPDF} title="Export PDF">
              <Download size={18} />
            </button>
            {canManage && (
              <button
                className="add-btn"
                onClick={() => { setSelectedRecord(null); setIsModalOpen(true); }}
              >
                <PlusCircle size={18} /> Add Tool
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Main Content Area ── */}
      {activeTab === 'inventory' ? (
        <div className="compliance-card" style={{ padding: 0, overflow: 'hidden' }}>
          <DataTable
            columns={columns}
            data={filteredRecords}
            loading={loading}
            onRowClick={(row) => { setSelectedRecord(row); setViewModalOpen(true); }}
          />
        </div>
      ) : (
        <LeasingBook
          tools={toolRecords}
          onPaymentToggle={async (id, y, m, p) => {
            await markLeasePayment(id, y, m, p);
            fetchTools();
          }}
        />
      )}

      <Modal isOpen={viewModalOpen} onClose={() => setViewModalOpen(false)} title="Tool Profile" wide>
        <RecordDetails data={selectedRecord?.rawData || selectedRecord} type="tool" />
      </Modal>

      <Modal
        isOpen={Boolean(holdersModalTool)}
        onClose={() => setHoldersModalTool(null)}
        title={`Taken By — ${holdersModalTool?.number || ''}${holdersModalTool?.model ? ` (${holdersModalTool.model})` : ''}`}
      >
        {holdersModalTool && (
          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '65vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: 'var(--text-dim)', paddingBottom: '6px', borderBottom: '1px solid var(--border)' }}>
              <span>
                <Users size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                Active Holders: <strong>{(holdersModalTool.activeHolders || []).length}</strong>
              </span>
              <span>
                In Stock: <strong>{holdersModalTool.stock ?? 0}</strong>
              </span>
            </div>

            {(holdersModalTool.activeHolders || []).length === 0 ? (
              <p style={{ margin: 0, color: 'var(--text-dim)', textAlign: 'center', padding: '16px 0' }}>
                All units are currently in the warehouse.
              </p>
            ) : (
              (holdersModalTool.activeHolders || []).map((h, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-main)'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <strong style={{ color: 'var(--text-main)' }}>
                        {h.type === 'Owner' ? '🏢 ' : '👤 '}{h.name}
                      </strong>
                      <span
                        className="status-badge"
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          background: h.type === 'Owner' ? 'var(--accent-soft)' : 'rgba(245, 158, 11, 0.15)',
                          color: h.type === 'Owner' ? 'var(--accent)' : '#b45309'
                        }}
                      >
                        Qty: {h.qty}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)', marginTop: '4px' }}>
                      {h.type === 'Customer' && h.phone && <span>📞 {h.phone} · </span>}
                      {h.type === 'Customer' && h.invoiceNo && <span>{h.invoiceNo} · </span>}
                      {h.type === 'Owner' && h.purpose && <span>{h.purpose} · </span>}
                      {h.returnDate ? `Due: ${new Date(h.returnDate).toLocaleDateString()}` : (h.takenDate ? `Taken: ${new Date(h.takenDate).toLocaleDateString()}` : '')}
                    </div>
                  </div>
                  <span className={`status-badge ${h.type === 'Owner' ? 'status-confirmed' : 'status-active'}`}>
                    {h.type === 'Owner' ? 'Owner Use' : (h.status || 'Rented')}
                  </span>
                </div>
              ))
            )}

            <div className="modal-actions" style={{ marginTop: '4px' }}>
              <button type="button" className="cancel-btn" onClick={() => setHoldersModalTool(null)}>
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={isModalOpen} onClose={() => { setIsModalOpen(false); setSelectedRecord(null); }} title={selectedRecord ? 'Edit Tool' : 'Register Tool'}>
        <ToolForm 
          initialData={selectedRecord} 
          onCancel={() => { setIsModalOpen(false); setSelectedRecord(null); }} 
          onSubmit={() => { fetchTools(); setIsModalOpen(false); setSelectedRecord(null); }} 
        />
      </Modal>
    </div>
  );
};

export default Tools;
