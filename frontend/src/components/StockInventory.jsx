import React, { useState, useEffect, useMemo } from 'react';
import { toolAPI, bookingAPI, invoiceAPI, accessoryAPI } from '../services/api';
import { Package, Search, RefreshCw, CheckCircle, Clock, MapPin, Hash, Tag, Banknote, ShoppingBag, User, Calendar, X, Download } from 'lucide-react';
import DataTable from './DataTable';
import PeriodDateFilter from './PeriodDateFilter';
import { matchesDateFilter, toLocalYMD } from '../utils/periodFilter';
import { generateGenericReportPDF } from '../utils/genericReportGenerator';
import '../styles/books.css';
import './StockInventory.css';

const toYMD = toLocalYMD;

const fmtDate = (raw) => {
  if (!raw) return '—';
  const d = new Date(raw);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString();
};

const StockInventory = () => {
  const [tools, setTools] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [accessories, setAccessories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedDate, setSelectedDate] = useState('');

  const today = toYMD(new Date());

  const fetchData = async () => {
    setLoading(true);
    try {
      const [tRes, bRes, iRes, aRes] = await Promise.allSettled([
        toolAPI.get(),
        bookingAPI.get(),
        invoiceAPI.get(),
        accessoryAPI.get()
      ]);
      setTools(tRes.status === 'fulfilled' && Array.isArray(tRes.value?.data) ? tRes.value.data : []);
      setBookings(bRes.status === 'fulfilled' && Array.isArray(bRes.value?.data) ? bRes.value.data : []);
      setInvoices(iRes.status === 'fulfilled' && Array.isArray(iRes.value?.data) ? iRes.value.data : []);
      setAccessories(aRes.status === 'fulfilled' && Array.isArray(aRes.value?.data) ? aRes.value.data : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const { toolsById, toolsByNo, accessoriesById, accessoriesByNo } = useMemo(() => {
    const tId = new Map();
    const tNo = new Map();
    tools.forEach((t) => {
      if (t._id) tId.set(String(t._id), t);
      if (t.number) tNo.set(String(t.number).toUpperCase(), t);
    });
    const aId = new Map();
    const aNo = new Map();
    accessories.forEach((a) => {
      if (a._id) aId.set(String(a._id), a);
      if (a.number) aNo.set(String(a.number).toUpperCase(), a);
    });
    return { toolsById: tId, toolsByNo: tNo, accessoriesById: aId, accessoriesByNo: aNo };
  }, [tools, accessories]);

  // Currently rented items extracted from active / unreturned booking items & accessories
  const rentedItems = useMemo(() => {
    const list = [];
    bookings.forEach((b) => {
      if (['Cancelled', 'Completed'].includes(b.status)) return;

      const bItems = Array.isArray(b.items) ? b.items : [];
      const bAccs = Array.isArray(b.accessories) ? b.accessories : [];
      const bSolds = Array.isArray(b.soldItems) ? b.soldItems : [];
      const customer = b.clientName || 'Customer';
      const refNo = b.invoiceNo || b.bookingId || '—';
      const location = b.returnLocation || b.pickupLocation || 'On Site';

      bItems.forEach((it, idx) => {
        const totalQty = Number(it.quantity) || 1;
        const returnedQty = Number(it.returnedQuantity) || 0;
        const remainingQty = Math.max(0, totalQty - returnedQty);
        if (remainingQty <= 0 || it.returnStatus === 'Returned') return;

        const toolRefId = it.tool && typeof it.tool === 'object' ? it.tool._id : it.tool;
        const matchedTool =
          (toolRefId && toolsById.get(String(toolRefId))) ||
          (it.toolNumber && toolsByNo.get(String(it.toolNumber).toUpperCase())) ||
          null;

        const dueDate = it.expectedReturnDate || b.returnDate;
        const dueYMD = toYMD(dueDate);
        const isOverdue = it.returnStatus === 'Overdue' || (dueYMD && dueYMD < today && it.returnStatus !== 'Paid Not Returned');
        const statusLabel = it.returnStatus === 'Paid Not Returned'
          ? 'Paid Not Returned'
          : isOverdue
            ? 'Overdue'
            : 'Rented';

        list.push({
          key: `bk-item-${b._id}-${it._id || idx}`,
          toolId: matchedTool?._id ? String(matchedTool._id) : (toolRefId ? String(toolRefId) : ''),
          itemNo: it.toolNumber || matchedTool?.number || '—',
          model: it.model || matchedTool?.model || 'Tool',
          itemType: 'Tool',
          category: matchedTool?.category || 'Tool',
          qty: remainingQty,
          dailyRate: Number(it.dailyRate ?? matchedTool?.dailyRate) || 0,
          customer,
          customerPhone: b.clientPhone || '',
          refNo,
          pickupDate: it.rentalDate || b.pickupDate,
          dueDate,
          statusLabel,
          isOverdue,
          location
        });
      });

      bAccs.forEach((acc, idx) => {
        const totalQty = Number(acc.quantity) || 1;
        const returnedQty = Number(acc.returnedQuantity) || 0;
        const remainingQty = Math.max(0, totalQty - returnedQty);
        if (remainingQty <= 0 || acc.returnStatus === 'Returned') return;

        const accRefId = acc.accessory && typeof acc.accessory === 'object' ? acc.accessory._id : acc.accessory;
        const matchedAcc =
          (accRefId && accessoriesById.get(String(accRefId))) ||
          (acc.number && accessoriesByNo.get(String(acc.number).toUpperCase())) ||
          null;

        const dueDate = acc.expectedReturnDate || b.returnDate;
        const dueYMD = toYMD(dueDate);
        const isOverdue = acc.returnStatus === 'Overdue' || (dueYMD && dueYMD < today && acc.returnStatus !== 'Paid Not Returned');
        const statusLabel = acc.returnStatus === 'Paid Not Returned'
          ? 'Paid Not Returned'
          : isOverdue
            ? 'Overdue'
            : 'Rented';

        list.push({
          key: `bk-acc-${b._id}-${acc._id || idx}`,
          toolId: '',
          itemNo: acc.number || matchedAcc?.number || '—',
          model: acc.name || matchedAcc?.name || 'Accessory',
          itemType: 'Accessory',
          category: matchedAcc?.category || 'Accessory',
          qty: remainingQty,
          dailyRate: Number(acc.price ?? matchedAcc?.price) || 0,
          customer,
          customerPhone: b.clientPhone || '',
          refNo,
          pickupDate: acc.rentalDate || b.pickupDate,
          dueDate,
          statusLabel,
          isOverdue,
          location
        });
      });

      // Legacy single-tool booking fallback
      if (bItems.length === 0 && bAccs.length === 0 && bSolds.length === 0 && b.tool && ['Confirmed', 'Active'].includes(b.status)) {
        const toolRefId = typeof b.tool === 'object' ? b.tool._id : b.tool;
        const matchedTool = (typeof b.tool === 'object' ? b.tool : null) || (toolRefId && toolsById.get(String(toolRefId)));
        const dueYMD = toYMD(b.returnDate);
        const isOverdue = Boolean(dueYMD && dueYMD < today);
        list.push({
          key: `bk-legacy-${b._id}`,
          toolId: matchedTool?._id ? String(matchedTool._id) : (toolRefId ? String(toolRefId) : ''),
          itemNo: matchedTool?.number || '—',
          model: matchedTool?.model || 'Tool',
          itemType: 'Tool',
          category: matchedTool?.category || 'Tool',
          qty: 1,
          dailyRate: Number(b.dailyRate ?? matchedTool?.dailyRate) || 0,
          customer,
          customerPhone: b.clientPhone || '',
          refNo,
          pickupDate: b.pickupDate,
          dueDate: b.returnDate,
          statusLabel: isOverdue ? 'Overdue' : 'Rented',
          isOverdue,
          location
        });
      }
    });

    return list.sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      return toYMD(a.dueDate).localeCompare(toYMD(b.dueDate));
    });
  }, [bookings, toolsById, toolsByNo, accessoriesById, accessoriesByNo, today]);

  // Sold items extracted from Bookings + standalone Invoices + Tools marked Sold
  const soldItems = useMemo(() => {
    const list = [];
    const seenBookingIds = new Set();
    const seenToolNumbers = new Set();

    bookings.forEach((b) => {
      if (b.status === 'Cancelled') return;
      const bSolds = Array.isArray(b.soldItems) ? b.soldItems : [];
      if (bSolds.length === 0) return;

      seenBookingIds.add(String(b._id));
      bSolds.forEach((s, idx) => {
        const qty = Number(s.quantity) || 1;
        const unitPrice = Number(s.price) || 0;
        const totalPrice = unitPrice * qty;
        const amountPaid = Number(s.amountPaid) || 0;
        const amountDue = Number(s.amountDue) || 0;

        const toolRefId = s.tool && typeof s.tool === 'object' ? s.tool._id : s.tool;
        const matchedTool =
          (toolRefId && toolsById.get(String(toolRefId))) ||
          (s.toolNumber && toolsByNo.get(String(s.toolNumber).toUpperCase())) ||
          null;

        const itemNo = s.toolNumber || matchedTool?.number || '—';
        if (itemNo !== '—') seenToolNumbers.add(itemNo.toUpperCase());

        list.push({
          key: `sold-bk-${b._id}-${s._id || idx}`,
          itemNo,
          model: s.model || matchedTool?.model || 'Item',
          category: matchedTool?.category || 'Sold Item',
          qty,
          unitPrice,
          totalPrice,
          amountPaid,
          amountDue,
          customer: b.clientName || 'Customer',
          customerPhone: b.clientPhone || '',
          refNo: b.invoiceNo || b.bookingId || '—',
          soldDate: b.pickupDate || b.createdAt
        });
      });
    });

    invoices.forEach((inv) => {
      if (inv.status === 'Cancelled') return;
      if (inv.bookingId && seenBookingIds.has(String(inv.bookingId))) return;
      const invSolds = Array.isArray(inv.soldItems) ? inv.soldItems : [];
      invSolds.forEach((s, idx) => {
        const qty = Number(s.quantity) || 1;
        const unitPrice = Number(s.price) || 0;
        const totalPrice = unitPrice * qty;
        const amountPaid = Number(s.amountPaid) || 0;
        const amountDue = Number(s.amountDue) || 0;

        const matchedTool = s.toolNumber ? toolsByNo.get(String(s.toolNumber).toUpperCase()) : null;
        const itemNo = s.toolNumber || matchedTool?.number || '—';
        if (itemNo !== '—') seenToolNumbers.add(itemNo.toUpperCase());

        list.push({
          key: `sold-inv-${inv._id}-${s._id || idx}`,
          itemNo,
          model: s.model || matchedTool?.model || 'Item',
          category: matchedTool?.category || 'Sold Item',
          qty,
          unitPrice,
          totalPrice,
          amountPaid,
          amountDue,
          customer: inv.clientName || 'Customer',
          customerPhone: inv.clientPhone || '',
          refNo: inv.invoiceNo || '—',
          soldDate: inv.date || inv.createdAt
        });
      });
    });

    // Direct tools marked as Sold without a booking/invoice entry
    tools.forEach((t) => {
      if (t.status !== 'Sold') return;
      const numKey = String(t.number || '').toUpperCase();
      if (numKey && seenToolNumbers.has(numKey)) return;
      list.push({
        key: `sold-tool-${t._id}`,
        itemNo: t.number || '—',
        model: t.model || 'Tool',
        category: t.category || 'Sold Item',
        qty: t.stock || 1,
        unitPrice: t.dailyRate || 0,
        totalPrice: (t.dailyRate || 0) * (t.stock || 1),
        amountPaid: 0,
        amountDue: 0,
        customer: 'Direct Sale',
        customerPhone: '',
        refNo: 'Inventory Status',
        soldDate: t.createdAt
      });
    });

    return list.sort((a, b) => toYMD(b.soldDate).localeCompare(toYMD(a.soldDate)));
  }, [bookings, invoices, tools, toolsById, toolsByNo]);

  // Tool stock status map for All / Available tabs & KPI cards
  const toolStatus = useMemo(() => {
    const rentedQtyByToolKey = new Map();
    const firstHolderByToolKey = new Map();

    rentedItems.forEach((r) => {
      if (r.itemType !== 'Tool') return;
      const keys = [r.toolId, r.itemNo && r.itemNo !== '—' ? r.itemNo.toUpperCase() : ''].filter(Boolean);
      keys.forEach((k) => {
        rentedQtyByToolKey.set(k, (rentedQtyByToolKey.get(k) || 0) + r.qty);
        if (!firstHolderByToolKey.has(k)) firstHolderByToolKey.set(k, r);
      });
    });

    return tools.map((tool) => {
      const idKey = tool._id ? String(tool._id) : '';
      const noKey = tool.number ? String(tool.number).toUpperCase() : '';
      const rentedQty = rentedQtyByToolKey.get(idKey) || rentedQtyByToolKey.get(noKey) || 0;
      const holder = firstHolderByToolKey.get(idKey) || firstHolderByToolKey.get(noKey) || null;
      const remainingStock = tool.stock ?? 0;

      let currentStatus = 'Available';
      if (tool.status === 'Sold') {
        currentStatus = 'Sold';
      } else if (rentedQty > 0 && remainingStock <= 0) {
        currentStatus = 'Rented';
      } else if (rentedQty > 0) {
        currentStatus = 'Partially Rented';
      } else if (tool.status && tool.status !== 'Available') {
        currentStatus = tool.status === 'Booked' ? 'Rented' : tool.status;
      }

      return {
        ...tool,
        remainingStock,
        rentedQty,
        holder,
        currentStatus
      };
    });
  }, [tools, rentedItems]);

  const filteredTools = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return toolStatus.filter((t) => {
      const matchSearch = !q ||
        (t.number || '').toLowerCase().includes(q) ||
        (t.model || '').toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q) ||
        (t.holder?.customer || '').toLowerCase().includes(q);
      const matchStatus =
        statusFilter === 'All' ||
        (statusFilter === 'Available' && (t.remainingStock > 0 || t.currentStatus === 'Available') && t.currentStatus !== 'Sold');
      return matchSearch && matchStatus;
    });
  }, [toolStatus, searchQuery, statusFilter]);

  const filteredRented = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return rentedItems.filter((r) => {
      const matchDate = !selectedDate ||
        matchesDateFilter(r.pickupDate, selectedDate) ||
        matchesDateFilter(r.dueDate, selectedDate);
      if (!matchDate) return false;
      if (!q) return true;
      return (
        r.itemNo.toLowerCase().includes(q) ||
        r.model.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.customer.toLowerCase().includes(q) ||
        r.refNo.toLowerCase().includes(q)
      );
    });
  }, [rentedItems, searchQuery, selectedDate]);

  const filteredSold = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return soldItems.filter((s) => {
      if (!matchesDateFilter(s.soldDate, selectedDate)) return false;
      if (!q) return true;
      return (
        s.itemNo.toLowerCase().includes(q) ||
        s.model.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.customer.toLowerCase().includes(q) ||
        s.refNo.toLowerCase().includes(q)
      );
    });
  }, [soldItems, searchQuery, selectedDate]);

  const stats = useMemo(() => {
    const total = tools.length;
    const available = toolStatus.filter((t) => t.currentStatus === 'Available' || t.currentStatus === 'Partially Rented').length;
    const rented = rentedItems.reduce((sum, r) => sum + r.qty, 0);
    const sold = soldItems.reduce((sum, s) => sum + s.qty, 0);
    return { total, available, rented, sold };
  }, [tools, toolStatus, rentedItems, soldItems]);

  const inventoryColumns = ['TOOL ID', 'MODEL', 'CATEGORY', 'IN STOCK', 'DAILY RATE', 'CURRENT STATUS', 'LOCATION'];
  const rentedColumns = ['ITEM ID', 'MODEL / ITEM', 'TYPE', 'QTY RENTED', 'CUSTOMER', 'INVOICE#', 'RENTED DATE', 'RETURN DATE', 'STATUS'];
  const soldColumns = ['ITEM ID', 'MODEL / ITEM', 'CATEGORY', 'QTY SOLD', 'SALE AMOUNT', 'CUSTOMER', 'INVOICE#', 'SOLD DATE', 'PAYMENT'];

  const handleExportPDF = () => {
    if (statusFilter === 'Rented') {
      generateGenericReportPDF(
        `Rented Items Report${selectedDate ? ` (${selectedDate})` : ''}`,
        rentedColumns,
        filteredRented.map((r) => ({
          'ITEM ID': r.itemNo,
          'MODEL / ITEM': r.model,
          'TYPE': r.category,
          'QTY RENTED': String(r.qty),
          'CUSTOMER': r.customerPhone ? `${r.customer} (${r.customerPhone})` : r.customer,
          'INVOICE#': r.refNo,
          'RENTED DATE': fmtDate(r.pickupDate),
          'RETURN DATE': fmtDate(r.dueDate),
          'STATUS': r.statusLabel
        })),
        'landscape'
      );
      return;
    }

    if (statusFilter === 'Sold') {
      generateGenericReportPDF(
        `Sold Items Report${selectedDate ? ` (${selectedDate})` : ''}`,
        soldColumns,
        filteredSold.map((s) => ({
          'ITEM ID': s.itemNo,
          'MODEL / ITEM': s.model,
          'CATEGORY': s.category,
          'QTY SOLD': String(s.qty),
          'SALE AMOUNT': `LKR ${s.totalPrice.toLocaleString()}`,
          'CUSTOMER': s.customerPhone ? `${s.customer} (${s.customerPhone})` : s.customer,
          'INVOICE#': s.refNo,
          'SOLD DATE': fmtDate(s.soldDate),
          'PAYMENT': s.amountDue > 0 ? `Due LKR ${s.amountDue.toLocaleString()}` : 'Paid'
        })),
        'landscape'
      );
      return;
    }

    generateGenericReportPDF(
      `Stock Overview Report - ${statusFilter}`,
      inventoryColumns,
      filteredTools.map((t) => ({
        'TOOL ID': t.number || '—',
        'MODEL': t.model || '—',
        'CATEGORY': t.category || '—',
        'IN STOCK': `${t.remainingStock}${t.rentedQty > 0 ? ` (${t.rentedQty} out)` : ''}`,
        'DAILY RATE': `LKR ${(t.dailyRate || 0).toLocaleString()}`,
        'CURRENT STATUS': t.currentStatus,
        'LOCATION': t.holder ? `${t.holder.customer} (${t.holder.location})` : (t.currentStatus === 'Sold' ? 'Sold Out' : 'Warehouse')
      })),
      'landscape'
    );
  };

  const renderDesktopTable = () => {
    if (statusFilter === 'Rented') {
      return (
        <DataTable
          columns={rentedColumns}
          data={filteredRented.map((r) => ({
            'ITEM ID': <strong style={{ color: 'var(--text-main)', fontFamily: 'monospace' }}>{r.itemNo}</strong>,
            'MODEL / ITEM': <strong style={{ color: 'var(--text-main)' }}>{r.model}</strong>,
            'TYPE': r.category,
            'QTY RENTED': <strong>{r.qty}</strong>,
            'CUSTOMER': (
              <div>
                <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{r.customer}</div>
                {r.customerPhone && <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>{r.customerPhone}</div>}
              </div>
            ),
            'INVOICE#': <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{r.refNo}</span>,
            'RENTED DATE': fmtDate(r.pickupDate),
            'RETURN DATE': fmtDate(r.dueDate),
            'STATUS': (
              <span className={`status-badge ${r.isOverdue ? 'status-overdue' : 'status-active'}`}>
                {r.statusLabel}
              </span>
            )
          }))}
          loading={loading}
          emptyMessage="No items are currently rented out."
        />
      );
    }

    if (statusFilter === 'Sold') {
      return (
        <DataTable
          columns={soldColumns}
          data={filteredSold.map((s) => ({
            'ITEM ID': <strong style={{ color: 'var(--text-main)', fontFamily: 'monospace' }}>{s.itemNo}</strong>,
            'MODEL / ITEM': <strong style={{ color: 'var(--text-main)' }}>{s.model}</strong>,
            'CATEGORY': s.category,
            'QTY SOLD': <strong>{s.qty}</strong>,
            'SALE AMOUNT': <strong style={{ color: 'var(--accent)' }}>LKR {s.totalPrice.toLocaleString()}</strong>,
            'CUSTOMER': (
              <div>
                <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{s.customer}</div>
                {s.customerPhone && <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>{s.customerPhone}</div>}
              </div>
            ),
            'INVOICE#': <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{s.refNo}</span>,
            'SOLD DATE': fmtDate(s.soldDate),
            'PAYMENT': (
              <span className={`status-badge ${s.amountDue > 0 ? 'status-unpaid' : 'status-paid'}`}>
                {s.amountDue > 0 ? `Due LKR ${s.amountDue.toLocaleString()}` : 'Paid'}
              </span>
            )
          }))}
          loading={loading}
          emptyMessage="No sold items found."
        />
      );
    }

    return (
      <DataTable
        columns={inventoryColumns}
        data={filteredTools.map((t) => ({
          'TOOL ID': <strong style={{ color: 'var(--text-main)', fontFamily: 'monospace' }}>{t.number}</strong>,
          'MODEL': t.model || '—',
          'CATEGORY': t.category || '—',
          'IN STOCK': (
            <span style={{ fontWeight: 700 }}>
              {t.remainingStock}{t.rentedQty > 0 ? ` (${t.rentedQty} out)` : ''}
            </span>
          ),
          'DAILY RATE': `LKR ${(t.dailyRate || 0).toLocaleString()}`,
          'CURRENT STATUS': (
            <span
              className={`status-badge ${
                t.currentStatus === 'Available'
                  ? 'status-completed'
                  : t.currentStatus === 'Sold'
                    ? 'status-confirmed'
                    : 'status-active'
              }`}
            >
              {t.currentStatus}
            </span>
          ),
          'LOCATION': t.holder ? `${t.holder.customer} (${t.holder.location})` : (t.currentStatus === 'Sold' ? 'Sold Out' : 'Warehouse')
        }))}
        loading={loading}
        emptyMessage="No tools found."
      />
    );
  };

  const renderMobileCards = () => {
    if (loading) {
      return (
        <div className="si-loading-state">
          <div className="shimmer-loader" style={{ height: '80px', borderRadius: '16px' }} />
          <div className="shimmer-loader" style={{ height: '80px', borderRadius: '16px', marginTop: '12px' }} />
          <div className="shimmer-loader" style={{ height: '80px', borderRadius: '16px', marginTop: '12px' }} />
        </div>
      );
    }

    if (statusFilter === 'Rented') {
      if (filteredRented.length === 0) {
        return (
          <div className="si-empty-state">
            <div className="si-empty-icon">📦</div>
            <p>No items are currently rented out</p>
          </div>
        );
      }
      return filteredRented.map((r) => (
        <div key={r.key} className="si-card si-card-rented">
          <div className="si-card-header">
            <div className="si-card-id">
              <Hash size={13} />
              {r.itemNo}
            </div>
            <span className={`status-badge ${r.isOverdue ? 'status-overdue' : 'status-active'}`}>
              {r.statusLabel}
            </span>
          </div>
          <div className="si-card-body">
            <div className="si-card-row">
              <Tag size={13} />
              <span className="si-card-label">Item</span>
              <span className="si-card-value">{r.model} (Qty: {r.qty})</span>
            </div>
            <div className="si-card-row">
              <User size={13} />
              <span className="si-card-label">Customer</span>
              <span className="si-card-value">{r.customer}</span>
            </div>
            <div className="si-card-row">
              <Calendar size={13} />
              <span className="si-card-label">Rented / Due</span>
              <span className="si-card-value">{fmtDate(r.pickupDate)} → {fmtDate(r.dueDate)}</span>
            </div>
            <div className="si-card-row">
              <MapPin size={13} />
              <span className="si-card-label">Invoice</span>
              <span className="si-card-value">{r.refNo}</span>
            </div>
          </div>
        </div>
      ));
    }

    if (statusFilter === 'Sold') {
      if (filteredSold.length === 0) {
        return (
          <div className="si-empty-state">
            <div className="si-empty-icon">🛒</div>
            <p>No sold items found</p>
          </div>
        );
      }
      return filteredSold.map((s) => (
        <div key={s.key} className="si-card si-card-sold">
          <div className="si-card-header">
            <div className="si-card-id">
              <Hash size={13} />
              {s.itemNo}
            </div>
            <span className={`status-badge ${s.amountDue > 0 ? 'status-unpaid' : 'status-paid'}`}>
              {s.amountDue > 0 ? `Due LKR ${s.amountDue.toLocaleString()}` : 'Paid'}
            </span>
          </div>
          <div className="si-card-body">
            <div className="si-card-row">
              <Tag size={13} />
              <span className="si-card-label">Item</span>
              <span className="si-card-value">{s.model} (Qty: {s.qty})</span>
            </div>
            <div className="si-card-row">
              <Banknote size={13} />
              <span className="si-card-label">Sale Amount</span>
              <span className="si-card-value" style={{ color: 'var(--accent)', fontWeight: 800 }}>
                LKR {s.totalPrice.toLocaleString()}
              </span>
            </div>
            <div className="si-card-row">
              <User size={13} />
              <span className="si-card-label">Customer</span>
              <span className="si-card-value">{s.customer}</span>
            </div>
            <div className="si-card-row">
              <Calendar size={13} />
              <span className="si-card-label">Sold Date</span>
              <span className="si-card-value">{fmtDate(s.soldDate)}</span>
            </div>
          </div>
        </div>
      ));
    }

    if (filteredTools.length === 0) {
      return (
        <div className="si-empty-state">
          <div className="si-empty-icon">📦</div>
          <p>No tools found</p>
        </div>
      );
    }

    return filteredTools.map((t) => (
      <div key={t._id} className={`si-card ${t.currentStatus === 'Rented' || t.currentStatus === 'Partially Rented' ? 'si-card-rented' : 'si-card-available'}`}>
        <div className="si-card-header">
          <div className="si-card-id">
            <Hash size={13} />
            {t.number}
          </div>
          <span className={`status-badge ${t.currentStatus === 'Available' ? 'status-completed' : 'status-active'}`}>
            {t.currentStatus}
          </span>
        </div>

        <div className="si-card-body">
          <div className="si-card-row">
            <Tag size={13} />
            <span className="si-card-label">Model</span>
            <span className="si-card-value">{t.model || '—'}</span>
          </div>
          <div className="si-card-row">
            <Package size={13} />
            <span className="si-card-label">Category</span>
            <span className="si-card-value">{t.category || '—'}</span>
          </div>
          <div className="si-card-row">
            <Banknote size={13} />
            <span className="si-card-label">Daily Rate</span>
            <span className="si-card-value" style={{ color: 'var(--accent)', fontWeight: 800 }}>
              LKR {(t.dailyRate || 0).toLocaleString()}
            </span>
          </div>
          <div className="si-card-row">
            <MapPin size={13} />
            <span className="si-card-label">Location</span>
            <span className="si-card-value">
              {t.holder ? t.holder.customer : 'Warehouse'}
            </span>
          </div>
        </div>
      </div>
    ));
  };

  return (
    <div className="book-container">

      {/* ── KPI Cards ── */}
      <div className="book-summary">
        <div className="summary-item">
          <label>Total Tools</label>
          <h3>{stats.total}</h3>
          <Package size={16} color="var(--accent)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
        </div>
        <div className="summary-item">
          <label>Available (In Stock)</label>
          <h3 style={{ color: 'var(--success)' }}>{stats.available}</h3>
          <CheckCircle size={16} color="var(--success)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
        </div>
        <div className="summary-item">
          <label>Rented Out</label>
          <h3 style={{ color: 'var(--warning)' }}>{stats.rented}</h3>
          <Clock size={16} color="var(--warning)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
        </div>
        <div className="summary-item">
          <label>Sold Items</label>
          <h3 style={{ color: 'var(--accent)' }}>{stats.sold}</h3>
          <ShoppingBag size={16} color="var(--accent)" style={{ position: 'absolute', top: '20px', right: '20px', opacity: 0.2 }} />
        </div>
      </div>

      {/* ── Filter Bar ── */}
      <div className="book-filters">
        <div className="bf-top-row">
          <div className="bf-search-tool-group" style={{ flexWrap: 'wrap' }}>
            <div className="search-box-unified">
              <Search className="search-icon" size={18} />
              <input
                type="text"
                placeholder="Search by ID, Model, Category or Customer…"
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
            {(statusFilter === 'Rented' || statusFilter === 'Sold') && (
              <PeriodDateFilter
                selectedDate={selectedDate}
                onDateChange={setSelectedDate}
              />
            )}
          </div>
          <div className="bf-action-btns">
            <button className="utility-icon-btn" onClick={fetchData} title="Refresh Data">
              <RefreshCw size={18} className={loading ? 'spinner' : ''} />
            </button>
            <button
              type="button"
              className="add-btn"
              onClick={handleExportPDF}
              title="Download PDF Report"
              style={{ height: '40px', padding: '0 14px', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
            >
              <Download size={16} /> <span>Download PDF</span>
            </button>
          </div>
        </div>

        <div className="bf-tabs-row">
          <div className="tab-switcher" style={{ margin: 0 }}>
            {[
              { key: 'All', label: 'All' },
              { key: 'Available', label: 'Available' },
              { key: 'Rented', label: `Rented (${rentedItems.length})` },
              { key: 'Sold', label: `Sold (${soldItems.length})` }
            ].map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={statusFilter === key ? 'active-tab' : ''}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Desktop Table ── */}
      <div className="compliance-card si-desktop-table">
        {renderDesktopTable()}
      </div>

      {/* ── Mobile Card Grid ── */}
      <div className="si-mobile-grid">
        {renderMobileCards()}
      </div>

    </div>
  );
};

export default StockInventory;
