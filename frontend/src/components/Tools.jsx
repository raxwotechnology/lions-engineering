import React, { useState, useEffect, useMemo } from 'react';
import DataTable from './DataTable';
import Modal from './Modal';
import { toolAPI, markLeasePayment } from '../services/api';
import { generatePDFReport } from '../utils/reportGenerator';
import { Download, Search, RefreshCw, PlusCircle, CheckCircle, AlertCircle, Package, Trash2, FileText, Eye, Users, ChevronDown, CreditCard, User, Building2, Phone, Calendar } from 'lucide-react';
import '../styles/forms.css';
import '../styles/books.css';
import './InventoryDashboard.css';
import RecordDetails from './RecordDetails';
import ToolForm from './ToolForm';
import { confirmDialog, toast } from '../utils/feedback';
import { formatDateDMY } from '../utils/dateFormat';

const getCategoryBadgeClass = (category = '') => {
  const cat = String(category).trim().toLowerCase();
  if (cat.includes('electric') || cat.includes('power')) return 'inv-cat-blue';
  if (cat.includes('kitchen') || cat.includes('wood') || cat.includes('welding')) return 'inv-cat-amber';
  if (cat.includes('garden') || cat.includes('agri')) return 'inv-cat-green';
  if (cat.includes('plumb') || cat.includes('water') || cat.includes('clean')) return 'inv-cat-indigo';
  return 'inv-cat-slate';
};

const getStatusPillClass = (status = 'Available') => {
  switch (status) {
    case 'Available':
      return 'is-available';
    case 'Booked':
      return 'is-booked';
    case 'Maintaining':
      return 'is-maintaining';
    case 'Under Repair':
    case 'Unavailable':
      return 'is-danger';
    default:
      return 'is-booked';
  }
};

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
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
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
      const formatted = raw.map(t => {
        const qty = t.stock ?? 1;
        const holdersCount = Array.isArray(t.activeHolders) ? t.activeHolders.length : 0;
        return {
          ...t,
          rawData: t,
          'TOOL ID / SERIAL': <strong className="inv-tool-id">{t.number || '—'}</strong>,
          'MODEL': <span className="inv-tool-model">{t.model || '—'}</span>,
          'CATEGORY': (
            <span className={`inv-cat-pill ${getCategoryBadgeClass(t.category)}`}>
              {(t.category || 'GENERAL').toUpperCase()}
            </span>
          ),
          'DAILY RATE': <strong className="inv-rate-val">LKR {(t.dailyRate || 0).toLocaleString()}</strong>,
          'QUANTITY': (
            <span className={`inv-qty-pill ${qty > 0 ? 'has-stock' : 'no-stock'}`}>
              {qty}
            </span>
          ),
          'CURRENTLY WITH': (
            <button
              type="button"
              className={`inv-eye-btn ${holdersCount > 0 ? 'has-holders' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setHoldersModalTool(t);
              }}
              title={holdersCount > 0 ? `View ${holdersCount} active holder(s)` : 'In Warehouse — click for details'}
            >
              <Eye size={16} />
              {holdersCount > 0 && <span className="inv-eye-dot" />}
            </button>
          ),
          'STATUS': (
            <div
              className={`inv-status-pill ${getStatusPillClass(t.status || 'Available')}`}
              onClick={e => e.stopPropagation()}
            >
              <span className="inv-status-dot" />
              <select
                className="inv-status-select"
                value={t.status || 'Available'}
                onChange={e => handleStatusChange(t._id, e.target.value)}
                aria-label={`Status for ${t.number || 'tool'}`}
              >
                <option value="Available">Available</option>
                <option value="Booked">Booked</option>
                <option value="Maintaining">Maintaining</option>
                <option value="Under Repair">Under Repair</option>
                <option value="Unavailable">Unavailable</option>
              </select>
              <ChevronDown size={14} className="inv-status-chevron" />
            </div>
          ),
          'ACTION': (
            <div className="table-actions inv-row-actions" onClick={e => e.stopPropagation()}>
              <button className="action-icon-btn inv-edit-btn" onClick={() => { setSelectedRecord(t); setIsModalOpen(true); }} title="Edit Tool">
                <FileText size={15} />
              </button>
              {canManage && (
                <button className="action-icon-btn inv-del-btn" onClick={() => handleDelete(t._id)} title="Delete Tool">
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          )
        };
      });
      setToolRecords(formatted);
    } catch (err) { console.error('Tools: Fetch failed', err); }
    finally { setLoading(false); }
  };

  const categories = useMemo(() => {
    const set = new Set();
    toolRecords.forEach(r => {
      const cat = (r.rawData?.category || '').trim();
      if (cat) set.add(cat);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [toolRecords]);

  const statuses = useMemo(() => {
    const base = ['Available', 'Booked', 'Maintaining', 'Under Repair', 'Unavailable'];
    const set = new Set(base);
    toolRecords.forEach(r => {
      const st = (r.rawData?.status || '').trim();
      if (st) set.add(st);
    });
    return Array.from(set);
  }, [toolRecords]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return toolRecords.filter(r => {
      const rd = r.rawData || {};
      const matchesSearch = !q ||
        (rd.number || '').toLowerCase().includes(q) ||
        (rd.model || '').toLowerCase().includes(q) ||
        (rd.category || '').toLowerCase().includes(q);
      const matchesCategory = categoryFilter === 'All' || (rd.category || '').trim() === categoryFilter;
      const matchesStatus = statusFilter === 'All' || (rd.status || 'Available').trim() === statusFilter;
      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [toolRecords, searchQuery, categoryFilter, statusFilter]);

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
      <div className="book-filters inv-tools-toolbar">
        <div className="bf-top-row inv-tools-row">
          <div className="tab-switcher inv-tools-switcher" style={{ margin: 0 }}>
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

          <div className="search-box-unified inv-tools-search">
            <Search className="search-icon" size={16} />
            <input
              type="text"
              placeholder="Search by tool ID, model or category"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>

          {activeTab === 'inventory' && (
            <div className="inv-tools-selects">
              <select
                className="bf-tool-select inv-filter-select"
                aria-label="Filter by Category"
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value)}
              >
                <option value="All">All Categories</option>
                {categories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
              <select
                className="bf-tool-select inv-filter-select"
                aria-label="Filter by Status"
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
              >
                <option value="All">All Statuses</option>
                {statuses.map(st => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>
          )}

          <div className="bf-action-btns inv-tools-actions">
            <button className="utility-icon-btn" onClick={fetchTools} title="Refresh Data">
              <RefreshCw size={17} className={loading ? 'spinner' : ''} />
            </button>
            <button className="utility-icon-btn" onClick={handleExportPDF} title="Export PDF">
              <Download size={17} />
            </button>
            {canManage && (
              <button
                className="add-btn inv-add-tool-btn"
                onClick={() => { setSelectedRecord(null); setIsModalOpen(true); }}
              >
                <PlusCircle size={17} /> Add Tool
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Main Content Area ── */}
      {activeTab === 'inventory' ? (
        <div className="compliance-card inv-tools-table-card" style={{ padding: 0, overflow: 'hidden' }}>
          <DataTable
            columns={columns}
            data={filteredRecords}
            loading={loading}
            onRowClick={(row) => { setSelectedRecord(row); setViewModalOpen(true); }}
          />
          {!loading && (
            <div className="inv-table-footer">
              Showing {filteredRecords.length} of {toolRecords.length} {toolRecords.length === 1 ? 'tool' : 'tools'}
            </div>
          )}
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
        {holdersModalTool && (() => {
          const holders = Array.isArray(holdersModalTool.activeHolders) ? holdersModalTool.activeHolders : [];
          const inStock = holdersModalTool.stock ?? 0;
          const totalOut = holders.reduce((s, h) => s + (Number(h.qty) || 1), 0);
          return (
            <div className="inv-holders-modal">
              <div className="inv-holders-summary">
                <div className="inv-holders-stat">
                  <div className="inv-holders-stat-icon is-indigo">
                    <Users size={16} />
                  </div>
                  <div>
                    <span className="inv-holders-stat-label">Active Holders</span>
                    <strong className="inv-holders-stat-val">
                      {holders.length} {holders.length === 1 ? 'Person' : 'People'}{totalOut > 0 ? ` (${totalOut} Out)` : ''}
                    </strong>
                  </div>
                </div>
                <div className="inv-holders-stat">
                  <div className={`inv-holders-stat-icon ${inStock > 0 ? 'is-green' : 'is-slate'}`}>
                    <Package size={16} />
                  </div>
                  <div>
                    <span className="inv-holders-stat-label">Warehouse Stock</span>
                    <strong className={`inv-holders-stat-val ${inStock > 0 ? 'is-green' : ''}`}>
                      {inStock} {inStock === 1 ? 'Unit' : 'Units'} Available
                    </strong>
                  </div>
                </div>
              </div>

              <div className="inv-holders-body">
                {holders.length === 0 ? (
                  <div className="inv-holders-empty">
                    <CheckCircle size={18} />
                    <span>All units are currently in the warehouse with no active checkouts.</span>
                  </div>
                ) : (
                  holders.map((h, idx) => {
                    const isOwner = h.type === 'Owner';
                    const rawStatus = isOwner ? 'Owner Use' : (h.status || 'Rented');
                    const statusTone = isOwner
                      ? 'is-indigo'
                      : String(rawStatus).toLowerCase().includes('overdue')
                        ? 'is-danger'
                        : String(rawStatus).toLowerCase().includes('confirm')
                          ? 'is-purple'
                          : 'is-green';
                    const displayDate = h.returnDate || h.takenDate;
                    const dateLabel = h.returnDate ? 'Due' : 'Taken';
                    return (
                      <div key={idx} className="inv-holder-item">
                        <div className="inv-holder-left">
                          <div className={`inv-holder-avatar ${isOwner ? 'is-owner' : ''}`}>
                            {isOwner ? <Building2 size={17} /> : <User size={17} />}
                          </div>
                          <div className="inv-holder-details">
                            <div className="inv-holder-name-row">
                              <strong className="inv-holder-name">{h.name || 'Customer'}</strong>
                              <span className={`inv-holder-qty ${isOwner ? 'is-owner' : ''}`}>
                                Qty: {h.qty || 1}
                              </span>
                            </div>
                            <div className="inv-holder-meta">
                              {!isOwner && h.phone && (
                                <span className="inv-holder-chip">
                                  <Phone size={12} /> {h.phone}
                                </span>
                              )}
                              {!isOwner && h.invoiceNo && (
                                <span className="inv-holder-chip is-inv">
                                  <FileText size={12} /> {h.invoiceNo}
                                </span>
                              )}
                              {isOwner && h.purpose && (
                                <span className="inv-holder-chip">{h.purpose}</span>
                              )}
                              {displayDate && (
                                <span className="inv-holder-chip">
                                  <Calendar size={12} /> {dateLabel}: {formatDateDMY(displayDate)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className={`inv-holder-status ${statusTone}`}>
                          <span className="inv-holder-status-dot" />
                          {rawStatus}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="inv-holders-footer">
                <button type="button" className="inv-holders-close-btn" onClick={() => setHoldersModalTool(null)}>
                  Close
                </button>
              </div>
            </div>
          );
        })()}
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
