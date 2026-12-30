import React, { useState, useEffect, useMemo } from 'react';
import DataTable from './DataTable';
import Modal from './Modal';
import CheckoutModal from './CheckoutModal';
import BookingForm from './BookingForm';
import RecordDetails from './RecordDetails';
import { bookingAPI, clientAPI } from '../services/api';
import api from '../services/api';
import { generateInvoicePDF } from '../utils/billingGenerator';
import { generateGenericReportPDF } from '../utils/genericReportGenerator';
import InvoiceForm from './InvoiceForm';
import { Download, Eye, Search, PlusCircle, RefreshCw, TrendingUp, Clock, CheckCircle, AlertCircle, Package, Bell, Trash2, Printer, FileText, Users, X, Send, MessageCircle, Calendar, Pencil, MoreVertical } from 'lucide-react';
import '../styles/forms.css';
import '../styles/books.css';
import { calculateBookingCosts } from '../utils/bookingCalculations';
import { confirmDialog, toast } from '../utils/feedback';
import { formatDateYMD } from '../utils/dateFormat';
import { getBookingOverdueInfo } from '../utils/overdueAlerts';

const BookingBook = ({ setActiveTab }) => {
  const userRole = localStorage.getItem('raxwo_user_role');
  const isDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const canManage = isDev || ['Admin', 'Manager'].includes(userRole);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editingItem, setEditingItem] = useState(null);
  const [success, setSuccess] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [paymentFilter, setPaymentFilter] = useState('All');
  const [returnRecord, setReturnRecord] = useState(null);
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [accounts, setAccounts] = useState([]);

  // Client lookup state (merged with main search)
  const [allClients, setAllClients] = useState([]);
  const [clientDetails, setClientDetails] = useState(null);
  const [clientPanelOpen, setClientPanelOpen] = useState(false);
  const [loadingClient, setLoadingClient] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Add client modal
  const [addClientOpen, setAddClientOpen] = useState(false);
  const [newClient, setNewClient] = useState({ name: '', contact: '', nic: '' });

  // Auto Invoice Modal
  const [autoInvoiceModalOpen, setAutoInvoiceModalOpen] = useState(false);
  const [autoInvoice, setAutoInvoice] = useState(null);
  const [openMenu, setOpenMenu] = useState(null);

  useEffect(() => {
    if (!openMenu) return;
    const closeMenu = () => setOpenMenu(null);
    const onKey = (e) => { if (e.key === 'Escape') setOpenMenu(null); };
    window.addEventListener('click', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const handleToggleMenu = (e, record) => {
    e.stopPropagation();
    const id = record._id || record.displayId;
    if (openMenu && openMenu.id === id) {
      setOpenMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuHeight = 225;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < menuHeight && spaceAbove > spaceBelow;
    setOpenMenu({
      id,
      record,
      top: openUpward ? Math.max(12, rect.top - menuHeight - 6) : Math.min(rect.bottom + 6, window.innerHeight - menuHeight - 12),
      right: Math.max(12, window.innerWidth - rect.right)
    });
  };

  const handlePrint = async (booking) => {
    try {
      const res = await api.get('invoices');
      const invoices = res.data || [];
      const invoice = invoices.find(inv => inv.bookingId === booking._id);
      const printPayload = {
        ...booking,
        ...(invoice || {}),
        items: (booking.items && booking.items.length > 0) ? booking.items : (invoice?.items || []),
        accessories: (booking.accessories && booking.accessories.length > 0) ? booking.accessories : (invoice?.accessories || []),
        totalDays: booking.totalDays || invoice?.totalDays || 1
      };
      generateInvoicePDF(printPayload, 'print');
    } catch (e) {
      generateInvoicePDF(booking, 'print');
    }
  };

  const handlePrintQuote = async (booking) => {
    try {
      const res = await api.get('invoices');
      const invoices = res.data || [];
      const invoice = invoices.find(inv => inv.bookingId === booking._id);
      const printPayload = {
        ...booking,
        ...(invoice || {}),
        items: (booking.items && booking.items.length > 0) ? booking.items : (invoice?.items || []),
        accessories: (booking.accessories && booking.accessories.length > 0) ? booking.accessories : (invoice?.accessories || []),
        totalDays: booking.totalDays || invoice?.totalDays || 1
      };
      generateInvoicePDF(printPayload, 'print');
    } catch (e) {
      generateInvoicePDF(booking, 'print');
    }
  };

  const handleView = (record) => {
    setSelectedRecord(record.rawData || record);
    setViewModalOpen(true);
  };

  const tableColumns = ['BOOKING', 'PICKUP', 'RETURN', 'DAYS', 'TOTAL', 'PAID', 'BALANCE', 'STATUS', 'ACTION'];

  useEffect(() => { 
    fetchBookings(); 
    fetchAllClients();
    fetchAccounts();
  }, []);

  const fetchAccounts = async () => {
    try {
      const res = await api.get('accounts');
      setAccounts(res.data || []);
    } catch (err) {
      console.error('Failed to fetch accounts');
    }
  };

  const fetchAllClients = async () => {
    try {
      const res = await clientAPI.get();
      setAllClients(res.data || []);
    } catch (err) {
      console.error('Failed to fetch clients');
    }
  };

  const fetchBookings = async () => {
    setLoading(true);
    try {
      const response = await bookingAPI.get();
      const rawData = Array.isArray(response.data) ? response.data : [];
      const formatted = rawData.map((item, index) => {
        let toolsLabel = '—';
        if (item.items && item.items.length > 0) {
          toolsLabel = item.items.length === 1
            ? item.items[0].toolNumber
            : `${item.items.length} Tools (${item.items.map(it => it.toolNumber).join(', ')})`;
        } else if (item.tool) {
          toolsLabel = typeof item.tool === 'object' ? item.tool.number : 'Tool';
        }

        return {
          ...item,
          rawData: item,
          overdueInfo: getBookingOverdueInfo(item),
          displayId: item.bookingId || `BK-${(index + 1).toString().padStart(3, '0')}`,
          displayInvoiceNo: item.invoiceNo || '',
          clientName: item.clientName,
          displayTool: toolsLabel,
          displayPickup: formatDateYMD(item.pickupDate),
          displayReturn: formatDateYMD(item.returnDate),
          totalDays: item.totalDays || 1,
          displayTotal: (item.totalAmount || 0).toLocaleString(),
          displayStatus: item.status || 'Confirmed'
        };
      });
      setBookings(formatted);
      setError(null);
    } catch (err) {
      console.error('RAXWO Bookings: Fetch failed', err);
      const msg = err.response?.data?.message || err.message || 'Connection issue: could not load bookings.';
      setError(`RAXWO Sync Error: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  const overdueCount = useMemo(
    () => bookings.filter(b => b.overdueInfo).length,
    [bookings]
  );

  const filteredRecords = useMemo(() => {
    return bookings.filter(r => {
      let matchStatus = true;
      if (statusFilter === 'Overdue') {
        matchStatus = Boolean(r.overdueInfo);
      } else if (statusFilter === 'Returned (Unpaid)') {
        matchStatus = r.status === 'Returned' && (r.balanceAmount || 0) > 0;
      } else if (statusFilter !== 'All') {
        matchStatus = r.status === statusFilter;
      }
      
      let matchPayment = true;
      if (paymentFilter === 'Paid') {
        matchPayment = (r.balanceAmount || 0) <= 0;
      } else if (paymentFilter === 'Unpaid') {
        matchPayment = (r.balanceAmount || 0) > 0;
      }

      const search = searchQuery.toLowerCase().trim();
      if (!search) return matchStatus && matchPayment;

      const matchSearch =
        r.clientName?.toLowerCase().includes(search) ||
        r.displayTool?.toLowerCase().includes(search) ||
        r.invoiceNo?.toLowerCase().includes(search) ||
        r.displayInvoiceNo?.toLowerCase().includes(search) ||
        r.bookingId?.toLowerCase().includes(search) ||
        (r.items && r.items.some(it => it.toolNumber?.toLowerCase().includes(search)));

      return matchStatus && matchPayment && matchSearch;
    });
  }, [bookings, statusFilter, paymentFilter, searchQuery]);

  // Flatten each booking into one row PER TOOL ITEM, so a booking with
  // multiple tools shows each tool on its own row (with its quantity)
  // instead of a collapsed "N Tools" summary. Used by both the table
  // and the Tool Reservations PDF report.
  const flatRows = useMemo(() => {
    const rows = [];
    filteredRecords.forEach((r) => {
      const items = Array.isArray(r.items) && r.items.length > 0 ? r.items : null;
      const bookingDays = Number(r.totalDays) || 1;

      const isSoldOnlyRow = !items && (!r.accessories || r.accessories.length === 0) && Array.isArray(r.soldItems) && r.soldItems.length > 0;
      if (items) {
        items.forEach((it, idx) => {
          const qty = Number(it.quantity) || 1;
          const rate = Number(it.dailyRate) || 0;
          const days = Number(it.rentalDays) || bookingDays;
          rows.push({
            ...r,
            _rowKey: `${r._id || r.displayId}-item-${idx}`,
            itemToolNumber: it.toolNumber || it.toolNo || '—',
            itemModel: it.model || it.name || '',
            itemQuantity: qty,
            itemDailyRate: rate,
            itemDays: days,
            itemLineTotal: rate * qty * days
          });
        });
      } else {
        // Legacy single-tool / accessory-only booking: one row.
        const toolObj = r.tool;
        const toolNumber = (typeof toolObj === 'object' && toolObj) ? (toolObj.number || '') : (r.toolNo || '');
        const model = (typeof toolObj === 'object' && toolObj) ? (toolObj.model || '') : (r.toolModel || '');
        const qty = Number(r.quantity) || 1;
        const rate = Number(r.dailyRate) || 0;
        const days = bookingDays;
        rows.push({
          ...r,
          _rowKey: `${r._id || r.displayId}-item-0`,
          itemToolNumber: isSoldOnlyRow ? (r.soldItems[0]?.toolNumber || 'SOLD') : (toolNumber || '—'),
          itemModel: isSoldOnlyRow ? (r.soldItems.map(s => s.model || 'Item').join(', ')) : model,
          itemQuantity: qty,
          itemDailyRate: rate,
          itemDays: isSoldOnlyRow ? '—' : days,
          totalDays: isSoldOnlyRow ? '—' : r.totalDays,
          // Legacy bookings rarely have a per-tool dailyRate saved separately
          // from the booking total, so fall back to the booking's total.
          itemLineTotal: rate > 0 ? (rate * qty * days) : (Number(r.totalAmount) || 0)
        });
      }
    });
    return rows;
  }, [filteredRecords]);

  // Unified search handler: filters bookings + looks up client profile
  const handleUnifiedSearch = async (value) => {
    setSearchQuery(value);
    setShowSuggestions(value.length > 0);

    if (!value.trim()) {
      setClientDetails(null);
      setClientPanelOpen(false);
      return;
    }

    // Check if the query matches an exact client name
    const matched = allClients.find(
      c => c.name?.toLowerCase() === value.toLowerCase().trim()
    );

    if (matched) {
      setLoadingClient(true);
      try {
        const res = await bookingAPI.getClientDetails(matched.name);
        setClientDetails(res.data);
        setClientPanelOpen(true);
      } catch (err) {
        setClientPanelOpen(false);
      } finally {
        setLoadingClient(false);
      }
    } else {
      setClientDetails(null);
      setClientPanelOpen(false);
    }
  };

  const handleSuggestionSelect = (name) => {
    handleUnifiedSearch(name);
    setShowSuggestions(false);
  };

  const handleAddClientSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await clientAPI.create({ ...newClient, status: 'Active' });
      setSuccess('Client added successfully');
      setAddClientOpen(false);
      fetchAllClients();
      setNewClient({ name: '', contact: '', nic: '' });
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError('Failed to add client');
    } finally {
      setLoading(false);
    }
  };

  const handleProcessFollowups = async () => {
    const ok = await confirmDialog({
      title: 'Automated Follow-up SMS',
      message: 'Process and send automated follow-up SMS for overdue bookings?',
      confirmText: 'Send SMS',
      type: 'info'
    });
    if (!ok) return;
    setLoading(true);
    try {
      const res = await bookingAPI.processFollowups();
      setSuccess(res.data.message);
      toast.success(res.data.message);
      fetchBookings();
      setTimeout(() => setSuccess(null), 5000);
    } catch (err) {
      setError('Failed to process follow-ups');
      toast.error('Failed to process follow-ups');
    } finally {
      setLoading(false);
    }
  };

  const handleProcessOverdueCharges = async () => {
    const ok = await confirmDialog({
      title: 'Calculate Overdue Charges',
      message: 'Calculate and apply daily overdue charges for all active rentals?',
      confirmText: 'Apply Charges',
      type: 'warning'
    });
    if (!ok) return;
    setLoading(true);
    try {
      const res = await bookingAPI.processOverdueCharges();
      setSuccess(res.data.message);
      toast.success(res.data.message);
      fetchBookings();
      setTimeout(() => setSuccess(null), 5000);
    } catch (err) {
      setError('Failed to process overdue charges');
      toast.error('Failed to process overdue charges');
    } finally {
      setLoading(false);
    }
  };

  const stats = useMemo(() => {
    const total = filteredRecords.length;
    const active = filteredRecords.filter(r => r.status === 'Active').length;
    const revenue = filteredRecords.reduce((sum, r) => sum + (r.totalAmount || 0), 0);
    return { total, active, revenue };
  }, [filteredRecords]);

  const handleEdit = (item) => {
    setEditingItem(item.rawData || item);
    setIsModalOpen(true);
  };

  const handleStatusCycle = async (e, record) => {
    e.stopPropagation();
    if (!canManage) return;

    const statuses = ['Confirmed', 'Active', 'Returned', 'Cancelled'];
    const currentIdx = statuses.indexOf(record.status || 'Confirmed');
    const nextStatus = statuses[(currentIdx + 1) % statuses.length];

    if (nextStatus === 'Returned') {
      setReturnRecord(record);
      setReturnModalOpen(true);
      return;
    }

    try {
      setLoading(true);
      await bookingAPI.update(record._id, { status: nextStatus });
      setSuccess(`Status updated to ${nextStatus}`);
      fetchBookings();
      window.dispatchEvent(new Event('raxwo_data_updated'));
      setTimeout(() => setSuccess(null), 2000);
    } catch (err) {
      setError('Quick update failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    const ok = await confirmDialog({
      title: 'Delete Booking Record',
      message: 'Are you sure you want to delete this booking record? This action cannot be undone.',
      confirmText: 'Delete Record',
      type: 'danger'
    });
    if (ok) {
      try {
        await bookingAPI.delete(id);
        setSuccess('Booking record deleted.');
        toast.success('Booking record deleted.');
        fetchBookings();
        window.dispatchEvent(new Event('raxwo_data_updated'));
        setTimeout(() => setSuccess(null), 3000);
      } catch (err) {
        setError('Could not delete record.');
        toast.error('Could not delete record.');
      }
    }
  };

  const handleMarkAsPaid = async (record) => {
    const rec = record.rawData || record;
    setReturnRecord(rec);
    setReturnModalOpen(true);
  };

  const handleNotify = async (e, record) => {
    e.stopPropagation();
    if (!record.clientPhone) return toast.warning('No phone number found for this customer.');
    const ok = await confirmDialog({
      title: 'Resend Booking SMS',
      message: `Resend booking SMS to ${record.clientName}?`,
      confirmText: 'Resend SMS',
      type: 'info'
    });
    if (!ok) return;
    setLoading(true);
    try {
      await bookingAPI.sendReminder(record._id);
      setSuccess(`SMS sent to ${record.clientName}`);
      toast.success(`SMS sent to ${record.clientName}`);
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      const errMsg = err.response?.data?.message || 'Failed to send SMS.';
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleWhatsApp = (e, record) => {
    e.stopPropagation();
    if (!record.clientPhone) return toast.warning('No phone number found.');

    const phone = record.clientPhone.replace(/[^0-9]/g, '');
    const billUrl = `${window.location.origin}/bill/${record._id}`;
    const total = Number(record.totalAmount || 0).toLocaleString();
    const paid = Number(record.advancePayment || 0).toLocaleString();
    const bal = Number(record.balanceAmount || 0).toLocaleString();
    const msg = encodeURIComponent(
      `Hello ${record.clientName || 'Customer'},\nHere is your rental bill from LION TOOLS:\nTotal: LKR ${total}\nPaid: LKR ${paid}\nBalance Due: LKR ${bal}\n\nView Bill Details online:\n${billUrl}\n\nThank you!`
    );
    window.open(`https://wa.me/${phone}?text=${msg}`, '_blank');
  };

  const handleFormSubmit = async (formData) => {
    setLoading(true);
    try {
      let createdBookingId = null;
      if (Array.isArray(formData)) {
        const res = await bookingAPI.bulkCreate(formData);
        const list = res.data?.bookings || res.data || [];
        const smsCount = list.filter((b) => b.smsSent).length;
        let msg = `${formData.length} separate booking(s) & invoice(s) created successfully.`;
        if (smsCount > 0) msg += ` ${smsCount} confirmation SMS sent.`;
        setSuccess(msg);
        toast.success(msg);
        const firstBooking = list[0];
        if (firstBooking) {
          try {
            const invRes = await api.get('invoices');
            const invoices = invRes.data || [];
            const generatedInvoice = invoices.find((inv) => inv.bookingId === firstBooking._id);
            if (generatedInvoice) {
              setAutoInvoice(generatedInvoice);
              setAutoInvoiceModalOpen(true);
            }
          } catch (err) {
            console.error('Failed to fetch auto-invoice', err);
          }
        }
      } else if (editingItem && editingItem._id) {
        await bookingAPI.update(editingItem._id, formData);
        setSuccess('Booking updated successfully.');
      } else {
        const res = await bookingAPI.create(formData);
        const booking = res.data;
        createdBookingId = booking?._id;
        let msg = 'Booking created successfully.';
        if (booking?.clientPhone) {
          if (booking.smsSent) {
            msg += ' Confirmation SMS sent to customer.';
          } else if (booking.smsError) {
            msg += ` SMS could not be sent: ${booking.smsError}`;
          }
        }
        setSuccess(msg);
        if (createdBookingId) {
          try {
            const invRes = await api.get('invoices');
            const invoices = invRes.data || [];
            const generatedInvoice = invoices.find((inv) => inv.bookingId === createdBookingId);
            if (generatedInvoice) {
              setAutoInvoice(generatedInvoice);
              setAutoInvoiceModalOpen(true);
            }
          } catch (err) {
            console.error('Failed to fetch auto-invoice', err);
          }
        }
      }
      fetchBookings();
      window.dispatchEvent(new Event('raxwo_data_updated'));
      setIsModalOpen(false);
      setEditingItem(null);
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      console.error('Save failed:', err);
      const msg = err.response?.data?.message || 'Failed to save booking.';
      setError(msg);
      toast.error('Booking Failed: ' + msg);
    } finally {
      setLoading(false);
    }
  };

  const handleExportPDF = () => {
    // One row per tool item, showing the tool's model name + code, its
    // quantity, and its OWN price (not the whole booking's total repeated).
    const reportRows = flatRows.map(r => ({
      ...r,
      displayTool: [
        r.itemModel || 'Tool',
        r.itemToolNumber && r.itemToolNumber !== '—' ? `(${r.itemToolNumber})` : '',
        r.itemQuantity > 1 ? `x${r.itemQuantity}` : ''
      ].filter(Boolean).join(' '),
      totalAmount: r.itemLineTotal,
      displayTotal: Number(r.itemLineTotal || 0).toLocaleString()
    }));
    generateGenericReportPDF('Tool Reservations Report', ['INV#', 'CUSTOMER', 'TOOL', 'PICKUP', 'RETURN', 'DAYS', 'TOTAL', 'PAID', 'BALANCE', 'STATUS'], reportRows);  };

  // Filtered suggestions for autocomplete dropdown
  const clientSuggestions = useMemo(() => {
    if (!searchQuery.trim() || !showSuggestions) return [];
    const q = searchQuery.toLowerCase();
    return allClients
      .filter(c => c.name?.toLowerCase().includes(q))
      .slice(0, 6)
      .map(c => c.name);
  }, [searchQuery, allClients, showSuggestions]);



  return (
    <div className="book-container">
      {/* ── Header ── */}
      <div className="book-header" style={{ marginBottom: '10px' }}>
        <div className="header-title">
          <h2>Rentals &amp; Bookings</h2>
        </div>
        <p className="header-subtitle">Reservations &amp; Dispatch</p>
      </div>

      {/* ── Summary ── */}
      <div className="book-summary">
        <div className="summary-item">
          <label>Total Reservations</label>
          <h3>{stats.total}</h3>
          <TrendingUp size={16} color="var(--accent)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
        </div>
        <div className="summary-item">
          <label>Tools in Use</label>
          <h3 style={{ color: 'var(--warning)' }}>{stats.active}</h3>
          <Clock size={16} color="var(--warning)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
        </div>
        <div className="summary-item">
          <label>Gross Revenue</label>
          <h3 style={{ color: 'var(--success)' }}>LKR {stats.revenue.toLocaleString()}</h3>
          <CheckCircle size={16} color="var(--success)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
        </div>
      </div>

      {/* ── Unified Filters & Search Bar ── */}
      <div className="book-filters">
        {/* ─ Row 1: Search + Payment Filter + Action Buttons ─ */}
        <div className="bf-top-row">
          <div className="bf-search-tool-group">
            <div className="search-box-unified" style={{ position: 'relative' }}>
              {loadingClient
                ? <RefreshCw className="search-icon spinner" size={18} />
                : <Search className="search-icon" size={18} />}
              <input
                type="text"
                placeholder="Search by customer name, tool ID, booking ID..."
                value={searchQuery}
                onChange={e => handleUnifiedSearch(e.target.value)}
                onFocus={() => searchQuery && setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                autoComplete="off"
              />
              {searchQuery && (
                <button
                  className="search-clear-btn"
                  onClick={() => { setSearchQuery(''); setClientDetails(null); setClientPanelOpen(false); setShowSuggestions(false); }}
                  title="Clear search"
                >
                  <X size={16} />
                </button>
              )}
              {/* Autocomplete dropdown */}
              {showSuggestions && clientSuggestions.length > 0 && (
                <ul className="search-suggestions">
                  {clientSuggestions.map(name => (
                    <li key={name} onMouseDown={() => handleSuggestionSelect(name)}>
                      <Users size={14} />
                      <span>{name}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <select
              className="bf-tool-select"
              aria-label="Filter by Payment Status"
              value={paymentFilter}
              onChange={e => setPaymentFilter(e.target.value)}
            >
              <option value="All">All Payments</option>
              <option value="Paid">Paid</option>
              <option value="Unpaid">Unpaid</option>
            </select>
          </div>

          <div className="bf-action-btns">
            <button className="utility-icon-btn" onClick={handleProcessOverdueCharges} title="Process Overdue Charges & SMS">
              <Calendar size={18} />
            </button>
            <button className="utility-icon-btn" onClick={handleProcessFollowups} title="Process 14-Day SMS Follow-ups">
              <Send size={18} />
            </button>
            <button className="utility-icon-btn" onClick={fetchBookings} title="Refresh">
              <RefreshCw size={20} className={loading ? 'spinner' : ''} />
            </button>
            <button className="utility-icon-btn" onClick={handleExportPDF} title="Export PDF">
              <Download size={20} />
            </button>
            {canManage && (
              <button className="add-btn" onClick={() => { setEditingItem(null); setIsModalOpen(true); }}>
                <PlusCircle size={20} /> New Booking
              </button>
            )}
          </div>
        </div>

        {/* ─ Row 2: Status Tabs ─ */}
        <div className="bf-tabs-row">
          <div className="tab-switcher" style={{ margin: 0 }}>
            {['All', 'Overdue', 'Confirmed', 'Active', 'Returned', 'Returned (Unpaid)', 'Cancelled', 'Completed'].map(s => (
              <button key={s} onClick={() => setStatusFilter(s)} className={statusFilter === s ? 'active-tab' : ''}>
                {s === 'Overdue' && overdueCount > 0 ? `Overdue (${overdueCount})` : s}
              </button>
            ))}
          </div>
        </div>

        {/* ─ Client Profile Card (shown when name matches) ─ */}
        {clientDetails && clientPanelOpen && (
          <div className="client-profile-inline">
            <div className="cpi-info">
              <div className="cpi-avatar">{clientDetails.client.name?.charAt(0).toUpperCase()}</div>
              <div>
                <div className="cpi-name">{clientDetails.client.name}</div>
                <div className="cpi-meta">{clientDetails.client.contact}{clientDetails.client.nic ? ` · ${clientDetails.client.nic}` : ''}</div>
              </div>
            </div>
            <div className="cpi-stats">
              <div className="cpi-stat">
                <span className="cpi-stat-label">Total Bookings</span>
                <span className="cpi-stat-value accent">{clientDetails.summary.totalBookings}</span>
              </div>
              <div className="cpi-stat">
                <span className="cpi-stat-label">Total Paid</span>
                <span className="cpi-stat-value success">
                  LKR {((clientDetails.summary.totalRevenue || 0) - (clientDetails.summary.totalOutstanding || 0)).toLocaleString()}
                </span>
              </div>
              <div className="cpi-stat">
                <span className="cpi-stat-label">Balance Due</span>
                <span className={`cpi-stat-value ${clientDetails.summary.totalOutstanding > 0 ? 'danger' : 'success'}`}>
                  LKR {(clientDetails.summary.totalOutstanding || 0).toLocaleString()}
                </span>
              </div>
              <div className="cpi-stat">
                <span className="cpi-stat-label">Deposit Held</span>
                <span className="cpi-stat-value accent">
                  LKR {(clientDetails.summary.totalDeposit || 0).toLocaleString()}
                </span>
              </div>
            </div>
            <button className="cpi-close" onClick={() => setClientPanelOpen(false)} title="Close profile">
              <X size={16} />
            </button>
          </div>
        )}
      </div>

      {success && <div className="form-info-banner" style={{ background: 'var(--success)', color: '#fff', border: 'none' }}><CheckCircle size={18} /> {success}</div>}
      {error && <div className="form-info-banner" style={{ background: 'var(--danger)', color: '#fff', border: 'none' }}><AlertCircle size={18} /> {error}</div>}

      <div className="compliance-card bk-table-card" style={{ padding: 0, overflow: 'hidden' }}>
        <DataTable
          columns={tableColumns}
          onRowClick={(row) => handleView(row)}
          data={filteredRecords.map(r => {
            const items = Array.isArray(r.items) && r.items.length > 0 ? r.items : null;
            const accs = Array.isArray(r.accessories) && r.accessories.length > 0 ? r.accessories : [];
            const sold = Array.isArray(r.soldItems) && r.soldItems.length > 0 ? r.soldItems : [];
            const isSoldOnly = !items && accs.length === 0 && sold.length > 0;

            const itemParts = [];
            if (items && items.length > 0) {
              items.forEach((it) => {
                const label = it.model
                  ? `${it.model}${it.toolNumber ? ` (${it.toolNumber})` : ''}`
                  : (it.toolNumber || 'Tool');
                itemParts.push(Number(it.quantity) > 1 ? `${label} x${it.quantity}` : label);
              });
            }
            if (accs.length > 0) {
              accs.forEach((a) => {
                itemParts.push(Number(a.quantity) > 1 ? `${a.name} x${a.quantity}` : (a.name || 'Part'));
              });
            }
            if (sold.length > 0) {
              sold.forEach((s) => {
                const sName = s.model || s.toolNumber || 'Item';
                itemParts.push(Number(s.quantity) > 1 ? `${sName} x${s.quantity}` : sName);
              });
            }
            if (itemParts.length === 0 && r.tool) {
              const toolObj = r.tool;
              const toolNum = (typeof toolObj === 'object' && toolObj) ? (toolObj.number || '') : (r.toolNo || '');
              const toolModel = (typeof toolObj === 'object' && toolObj) ? (toolObj.model || '') : (r.toolModel || '');
              if (toolModel || toolNum) {
                itemParts.push(toolModel ? `${toolModel}${toolNum ? ` (${toolNum})` : ''}` : toolNum);
              }
            }

            const itemsSummary = itemParts.join(', ') || 'Rental Order';
            const customerSubline = `${r.clientName || 'Walk-in customer'} · ${itemsSummary}`;
            const refCode = r.displayInvoiceNo || r.displayId || '—';
            const pickupSlash = r.displayPickup && r.displayPickup !== '—' ? r.displayPickup.replace(/-/g, '/') : '—';
            const returnSlash = r.displayReturn && r.displayReturn !== '—' ? r.displayReturn.replace(/-/g, '/') : '—';
            const daysNum = Number(r.totalDays) || 1;
            const totalAmt = Number(r.totalAmount || 0);
            const paidAmt = Number(r.advancePayment || 0);
            const balAmt = Math.max(0, Number(r.balanceAmount || 0));
            const isFullyPaid = balAmt <= 0;
            const statusText = isFullyPaid ? 'Paid' : (r.displayStatus || 'Confirmed');
            const getStatusTone = (st) => {
              const s = String(st).toLowerCase();
              if (s === 'paid' || s === 'returned' || s === 'completed') return 'is-paid';
              if (s === 'active') return 'is-active';
              if (s === 'pending') return 'is-pending';
              if (s === 'cancelled') return 'is-danger';
              return 'is-confirmed';
            };
            const rowMenuId = r._id || r.displayId;
            const isMenuOpen = openMenu && openMenu.id === rowMenuId;

            return {
              ...r,
              BOOKING: (
                <div className="bk-booking-cell" title={`${refCode}\n${customerSubline}`}>
                  <strong className="bk-ref-id">{refCode}</strong>
                  <span className="bk-ref-sub">{customerSubline}</span>
                </div>
              ),
              PICKUP: <span className="bk-date-text">{pickupSlash}</span>,
              RETURN: isSoldOnly ? (
                <span className="bk-muted">—</span>
              ) : r.overdueInfo ? (
                <div className="bk-return-cell">
                  <span className="bk-date-text">{returnSlash}</span>
                  <span className="bk-overdue-pill">OVERDUE ({r.overdueInfo.overdueDays}D)</span>
                </div>
              ) : (
                <span className="bk-date-text">{returnSlash}</span>
              ),
              DAYS: isSoldOnly ? (
                <span className="bk-muted">—</span>
              ) : (
                <span className="bk-days-text">{daysNum} {daysNum === 1 ? 'day' : 'days'}</span>
              ),
              TOTAL: <strong className="bk-amt-total">LKR {totalAmt.toLocaleString()}</strong>,
              PAID: (
                <span className={`bk-amt-paid ${paidAmt > 0 ? 'has-paid' : ''}`}>
                  LKR {paidAmt.toLocaleString()}
                </span>
              ),
              BALANCE: (
                <div className="bk-balance-cell">
                  <strong className={`bk-amt-balance ${balAmt > 0 ? 'has-due' : ''}`}>
                    LKR {balAmt.toLocaleString()}
                  </strong>
                  {balAmt > 0 && paidAmt > 0 && (
                    <span className="bk-partial-pill">Partial Paid</span>
                  )}
                </div>
              ),
              STATUS: isFullyPaid ? (
                <span className="bk-status-pill is-paid">PAID</span>
              ) : canManage ? (
                <div className="bk-status-select-wrap" onClick={e => e.stopPropagation()}>
                  <select
                    className={`bk-status-pill is-select ${getStatusTone(statusText)}`}
                    value={r.displayStatus || 'Confirmed'}
                    onChange={async (e) => {
                      e.stopPropagation();
                      try {
                        await bookingAPI.update(r._id, { status: e.target.value });
                        fetchBookings();
                        window.dispatchEvent(new Event('raxwo_data_updated'));
                        toast.success('Status updated to ' + e.target.value);
                      } catch (err) { toast.error('Failed to update status.'); }
                    }}
                    aria-label={`Status for ${refCode}`}
                  >
                    <option value="Confirmed">CONFIRMED</option>
                    <option value="Active">ACTIVE</option>
                    <option value="Returned">RETURNED</option>
                    <option value="Cancelled">CANCELLED</option>
                    <option value="Completed">COMPLETED</option>
                  </select>
                  {r.displayStatus === 'Returned' && (
                    <span className="bk-unpaid-sub">(Unpaid)</span>
                  )}
                </div>
              ) : (
                <span className={`bk-status-pill ${getStatusTone(statusText)}`}>
                  {String(statusText).toUpperCase()}
                </span>
              ),
              ACTION: (
                <div className="bk-row-actions" onClick={e => e.stopPropagation()}>
                  <button
                    type="button"
                    className="bk-icon-btn is-view"
                    onClick={() => handleView(r)}
                    title="View Details"
                  >
                    <Eye size={16} />
                  </button>
                  <button
                    type="button"
                    className="bk-icon-btn"
                    onClick={(e) => { e.stopPropagation(); handlePrint(r.rawData); }}
                    title="Print Bill"
                  >
                    <Printer size={16} />
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      className="bk-icon-btn"
                      onClick={(e) => { e.stopPropagation(); handleEdit(r); }}
                      title="Edit Booking"
                    >
                      <Pencil size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={`bk-icon-btn is-more ${isMenuOpen ? 'is-open' : ''}`}
                    onClick={(e) => handleToggleMenu(e, r)}
                    title="More options"
                    aria-expanded={Boolean(isMenuOpen)}
                  >
                    <MoreVertical size={16} />
                  </button>
                </div>
              )
            };
          })}
          loading={loading}
        />
        {!loading && (
          <div className="bk-table-footer">
            Showing {filteredRecords.length} of {bookings.length} {bookings.length === 1 ? 'booking' : 'bookings'}
          </div>
        )}
      </div>

      {openMenu && openMenu.record && (
        <div
          className="bk-action-menu"
          style={{ top: `${openMenu.top}px`, right: `${openMenu.right}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          {canManage && openMenu.record.status !== 'Draft' && openMenu.record.status !== 'Cancelled' && (
            <button
              type="button"
              className="bk-menu-item"
              onClick={() => {
                const rec = openMenu.record.rawData || openMenu.record;
                setOpenMenu(null);
                setReturnRecord(rec);
                setReturnModalOpen(true);
              }}
            >
              <Package size={15} />
              <span>Mark as returned</span>
            </button>
          )}
          <button
            type="button"
            className="bk-menu-item"
            onClick={() => {
              const rec = openMenu.record.rawData || openMenu.record;
              setOpenMenu(null);
              handlePrintQuote(rec);
            }}
          >
            <FileText size={15} />
            <span>View invoice</span>
          </button>
          <button
            type="button"
            className="bk-menu-item"
            onClick={(e) => {
              const rec = openMenu.record;
              setOpenMenu(null);
              handleNotify(e, rec);
            }}
          >
            <Bell size={15} />
            <span>Send payment reminder</span>
          </button>
          <button
            type="button"
            className="bk-menu-item"
            onClick={(e) => {
              const rec = openMenu.record;
              setOpenMenu(null);
              handleWhatsApp(e, rec);
            }}
          >
            <MessageCircle size={15} />
            <span>Message on WhatsApp</span>
          </button>
          {canManage && (
            <>
              <div className="bk-menu-divider" />
              <button
                type="button"
                className="bk-menu-item is-danger"
                onClick={() => {
                  const id = openMenu.record._id;
                  setOpenMenu(null);
                  handleDelete(id);
                }}
              >
                <Trash2 size={15} />
                <span>Delete booking</span>
              </button>
            </>
          )}
        </div>
      )}

      <Modal isOpen={viewModalOpen} onClose={() => setViewModalOpen(false)} title="Booking Details" wide>
        <RecordDetails data={selectedRecord} type="booking" />
        <div className="modal-actions" style={{ marginTop: 0, paddingTop: 16 }}>
          <button type="button" className="cancel-btn" onClick={() => setViewModalOpen(false)}>Close</button>
          {canManage && selectedRecord && (
            <button type="button" className="submit-btn" onClick={() => { setViewModalOpen(false); handleEdit({ rawData: selectedRecord }); }}>
              Edit Booking
            </button>
          )}
        </div>
      </Modal>

      <CheckoutModal
        isOpen={returnModalOpen}
        onClose={() => setReturnModalOpen(false)}
        bookingRecord={returnRecord}
        accounts={accounts}
        onComplete={(updatedRecord) => {
          setSuccess('Processed successfully.');
          fetchBookings();
          window.dispatchEvent(new Event('raxwo_data_updated'));
          if (updatedRecord && updatedRecord._id) {
            setReturnRecord(updatedRecord);
          } else {
            setReturnModalOpen(false);
          }
          setTimeout(() => setSuccess(null), 3000);
        }}
      />

      <Modal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setEditingItem(null); }}
        title={editingItem ? 'Edit Booking' : 'New Tool Booking'}
        wide={true}
      >
        <BookingForm onSubmit={handleFormSubmit} onCancel={() => { setIsModalOpen(false); setEditingItem(null); }} initialData={editingItem} />
      </Modal>

      {/* ── Add Client Modal ── */}
      <Modal isOpen={addClientOpen} onClose={() => setAddClientOpen(false)} title="Add New Customer">
        <form onSubmit={handleAddClientSubmit} className="hire-form" style={{ padding: '20px' }}>
          <div className="form-group">
            <label>Customer Name *</label>
            <input required type="text" value={newClient.name} onChange={e => setNewClient({ ...newClient, name: e.target.value })} />
          </div>
          <div className="form-group">
            <label>Contact Number</label>
            <input type="text" value={newClient.contact} onChange={e => setNewClient({ ...newClient, contact: e.target.value })} />
          </div>
          <div className="form-group">
            <label>NIC / Passport</label>
            <input type="text" value={newClient.nic} onChange={e => setNewClient({ ...newClient, nic: e.target.value })} />
          </div>
          <div className="modal-actions" style={{ marginTop: '20px' }}>
            <button type="button" className="cancel-btn" onClick={() => setAddClientOpen(false)}>Cancel</button>
            <button type="submit" className="submit-btn" disabled={loading}>{loading ? 'Saving...' : 'Add Customer'}</button>
          </div>
        </form>
      </Modal>

      {/* ── Auto Invoice Modal ── */}
      <Modal isOpen={autoInvoiceModalOpen} onClose={() => { setAutoInvoiceModalOpen(false); setAutoInvoice(null); }} title="Professional Bill" wide={true}>
        <div style={{ marginBottom: '15px', background: 'var(--success-soft)', color: 'var(--success)', padding: '10px 15px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
          <CheckCircle size={18} /> Booking confirmed. Confirmation SMS was sent using your Settings template.
        </div>
        {autoInvoice && (
          <InvoiceForm
            initialData={autoInvoice}
            onSubmit={async (d) => {
              await api.put(`/invoices/${autoInvoice._id}`, d);
              setAutoInvoiceModalOpen(false);
              generateInvoicePDF(d, 'print');
              if (setActiveTab) {
                setActiveTab('invoices');
              }
            }}
            onCancel={() => setAutoInvoiceModalOpen(false)}
          />
        )}
      </Modal>
    </div>
  );
};

export default BookingBook;