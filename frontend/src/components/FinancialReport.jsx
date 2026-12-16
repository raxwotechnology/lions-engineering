import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Download, TrendingUp, TrendingDown, Wallet, FileText, RefreshCw, Package, Calendar, Filter, Coins, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import api, { hireAPI, bookingAPI, salaryAPI, paymentAPI, extraIncomeAPI, expenseAPI, toolAPI } from '../services/api';
import { generateGenericReportPDF } from '../utils/genericReportGenerator';
import logoUrl from '../logo.png';
import '../styles/report.css';
import { toast } from '../utils/feedback';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const currentYear = new Date().getFullYear();
const YEARS = Array.from({ length: 5 }, (_, i) => currentYear - i);

const formatBookingItemsLabel = (b) => {
  const parts = [];
  if (Array.isArray(b.items)) {
    b.items.forEach((it) => {
      if (it.toolNumber || it.model) {
        parts.push(`${it.toolNumber || ''}${it.model ? ` (${it.model})` : ''} x${it.quantity || 1}`.trim());
      }
    });
  }
  if (Array.isArray(b.accessories)) {
    b.accessories.forEach((a) => {
      if (a.name) parts.push(`${a.name} x${a.quantity || 1}`);
    });
  }
  if (Array.isArray(b.soldItems)) {
    b.soldItems.forEach((s) => {
      parts.push(`Sold: ${s.toolNumber || s.model || 'Item'} x${s.quantity || 1}`);
    });
  }
  if (parts.length === 0 && b.tool) {
    parts.push(typeof b.tool === 'object' ? (b.tool.number || b.tool.model || 'Tool') : 'Tool');
  }
  return parts.join(', ') || '—';
};

const toLocalYMD = (raw) => {
  if (!raw) return '';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const FinancialReport = ({ appSettings }) => {
  const [data, setData] = useState({ hires: [], bookings: [], salaries: [], payments: [], extraIncome: [], expenses: [], tools: [] });
  const [settings, setSettings] = useState(appSettings || null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('All');
  const [selectedYear, setSelectedYear] = useState(String(currentYear));
  const [selectedDate, setSelectedDate] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const reportRef = useRef(null);

  useEffect(() => {
    if (appSettings) {
      setSettings(appSettings);
    } else {
      api.get('settings').then(res => setSettings(res.data)).catch(() => {});
    }
  }, [appSettings]);

  const fetchAll = async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    try {
      const [h, b, s, p, ei, ex, t] = await Promise.all([
        hireAPI.get(),
        bookingAPI.get(),
        salaryAPI.get(),
        paymentAPI.get(),
        extraIncomeAPI.get(),
        expenseAPI.get(),
        toolAPI.get()
      ]);
      setData({
        hires: h.data || [],
        bookings: b.data || [],
        salaries: s.data || [],
        payments: p.data || [],
        extraIncome: ei.data || [],
        expenses: ex.data || [],
        tools: t.data || []
      });
    } catch (err) {
      console.error('Report fetch failed:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAll();

    const interval = setInterval(() => fetchAll(true), 10000);
    const handleRefresh = () => fetchAll(true);

    window.addEventListener('focus', handleRefresh);
    window.addEventListener('raxwo_data_updated', handleRefresh);
    window.addEventListener('raxwo_lease_updated', handleRefresh);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleRefresh);
      window.removeEventListener('raxwo_data_updated', handleRefresh);
      window.removeEventListener('raxwo_lease_updated', handleRefresh);
    };
  }, []);

  const filterByPeriod = (records, dateField = 'date') => {
    return records.filter(r => {
      const raw = r[dateField] || r.createdAt;
      if (selectedDate) {
        return toLocalYMD(raw) === selectedDate;
      }
      const d = new Date(raw);
      const yearMatch = d.getFullYear() === parseInt(selectedYear);
      const monthMatch = selectedMonth === 'All' || d.getMonth() === MONTHS.indexOf(selectedMonth);
      return yearMatch && monthMatch;
    });
  };

  const filterSalaries = (records) => {
    return records.filter(r => {
      if (selectedDate) {
        return toLocalYMD(r.paymentDate || r.createdAt) === selectedDate;
      }
      const period = r.month || '';
      if (selectedMonth === 'All') return period.includes(selectedYear);
      return period.includes(selectedMonth) && period.includes(selectedYear);
    });
  };

  const stats = useMemo(() => {
    const fHires = filterByPeriod(data.hires, 'date');
    const fBookings = filterByPeriod(data.bookings, 'date');
    const fSalaries = filterSalaries(data.salaries);

    // Deduplicate Payment records that may reference the same bookingId / invoiceId
    const dedupedPaymentsMap = new Map();
    (data.payments || []).forEach((p) => {
      const key = p.bookingId
        ? `bk:${p.bookingId}`
        : p.invoiceId
          ? `inv:${p.invoiceId}`
          : `id:${p._id}`;
      const amt = parseFloat(p.takenAmount || p.paidAmount) || 0;
      const existing = dedupedPaymentsMap.get(key);
      if (!existing || amt >= (parseFloat(existing.takenAmount || existing.paidAmount) || 0)) {
        dedupedPaymentsMap.set(key, p);
      }
    });
    const dedupedPayments = Array.from(dedupedPaymentsMap.values());
    const rawFPayments = filterByPeriod(dedupedPayments, 'date');

    // Ensure every paid booking in the selected period reflects its collected advance/payment
    const seenBookingIds = new Set(
      rawFPayments.map((p) => (p.bookingId ? String(p.bookingId) : '')).filter(Boolean)
    );
    const seenInvoiceIds = new Set(
      rawFPayments.map((p) => (p.invoiceId ? String(p.invoiceId) : '')).filter(Boolean)
    );
    const syntheticBookingPayments = [];
    fBookings.forEach((b) => {
      const paid = parseFloat(b.advancePayment) || 0;
      if (paid <= 0) return;
      const hasBk = seenBookingIds.has(String(b._id));
      const hasInv = b.invoiceId && seenInvoiceIds.has(String(b.invoiceId));
      if (!hasBk && !hasInv) {
        syntheticBookingPayments.push({
          _id: `bk-pay-${b._id}`,
          bookingId: b._id,
          invoiceNo: b.invoiceNo || b.bookingId || '—',
          client: b.clientName || '—',
          tool: formatBookingItemsLabel(b),
          takenAmount: paid,
          paidAmount: paid,
          paymentMethod: b.paymentMethod || 'Cash',
          date: b.createdAt || b.pickupDate
        });
      }
    });

    const fPayments = [...rawFPayments, ...syntheticBookingPayments].filter(
      (r) => (parseFloat(r.takenAmount || r.paidAmount) || 0) > 0
    );
    const fExtraIncome = filterByPeriod(data.extraIncome, 'date');
    const fExpenses = filterByPeriod(data.expenses, 'date');

    const totalHireRevenue = fHires.reduce((s, r) => s + (parseFloat(r.totalAmount || r.billAmount) || 0), 0);
    const totalBookingRevenue = fBookings.reduce((s, r) => s + (parseFloat(r.totalAmount || r.amount) || 0), 0);
    const totalRentalRevenue = totalHireRevenue + totalBookingRevenue;

    const totalSalary = fSalaries.reduce((s, r) => s + (parseFloat(r.netPay) || 0), 0);
    const totalPayments = fPayments.reduce((s, r) => s + (parseFloat(r.takenAmount || r.paidAmount) || 0), 0);
    const totalExtraIncome = fExtraIncome.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
    const totalOtherExp = fExpenses.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);

    const leaseEntries = [];
    const totalLeasing = data.tools
      .filter(v => v.hasLeasing && v.monthlyPremium)
      .reduce((s, v) => {
        const premium = parseFloat(v.monthlyPremium) || 0;
        const payments = v.leasePayments || [];
        if (selectedDate) {
          const matched = payments.filter(lp =>
            lp.paid && lp.paidDate && toLocalYMD(lp.paidDate) === selectedDate
          );
          matched.forEach((lp) => leaseEntries.push({
            toolNumber: v.number || '—',
            model: v.model || '—',
            company: v.leasingCompany || 'Leasing',
            period: lp.paidDate ? toLocalYMD(lp.paidDate) : selectedDate,
            amount: premium
          }));
          return s + matched.length * premium;
        } else if (selectedMonth === 'All') {
          const matched = payments.filter(lp =>
            lp.year === parseInt(selectedYear) && lp.paid
          );
          matched.forEach((lp) => leaseEntries.push({
            toolNumber: v.number || '—',
            model: v.model || '—',
            company: v.leasingCompany || 'Leasing',
            period: `${MONTHS[(lp.month || 1) - 1] || lp.month} ${lp.year}`,
            amount: premium
          }));
          return s + matched.length * premium;
        } else {
          const monthIdx = MONTHS.indexOf(selectedMonth) + 1;
          const entry = payments.find(lp =>
            lp.year === parseInt(selectedYear) && lp.month === monthIdx && lp.paid
          );
          if (entry) {
            leaseEntries.push({
              toolNumber: v.number || '—',
              model: v.model || '—',
              company: v.leasingCompany || 'Leasing',
              period: `${selectedMonth} ${selectedYear}`,
              amount: premium
            });
          }
          return s + (entry ? premium : 0);
        }
      }, 0);

    const totalIncome = totalRentalRevenue + totalExtraIncome;
    const totalExpense = totalSalary + totalOtherExp + totalLeasing;
    const netProfit = totalIncome - totalExpense;
    const cashBalance = (totalPayments + totalExtraIncome) - totalExpense;

    const paymentsByMethod = fPayments.reduce((acc, r) => {
      const method = r.paymentMethod || 'Cash';
      const amount = parseFloat(r.takenAmount || r.paidAmount) || 0;
      if (!acc[method]) acc[method] = 0;
      acc[method] += amount;
      return acc;
    }, {});

    return {
      fHires, fBookings, fSalaries, fPayments, fExtraIncome, fExpenses, leaseEntries,
      totalRentalRevenue, totalHireRevenue, totalBookingRevenue,
      totalSalary, totalPayments, totalExtraIncome, totalOtherExp, totalLeasing,
      totalIncome, totalExpense, netProfit, cashBalance,
      paymentsByMethod
    };
  }, [data, selectedMonth, selectedYear, selectedDate]);

  const formattedSelectedDate = selectedDate
    ? new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
    : '';

  const periodLabel = selectedDate
    ? `Daily (${formattedSelectedDate})`
    : selectedMonth === 'All'
      ? `Full Year ${selectedYear}`
      : `${selectedMonth} ${selectedYear}`;

  const periodFileSuffix = selectedDate
    ? selectedDate
    : (selectedMonth === 'All' ? selectedYear : `${selectedMonth}_${selectedYear}`);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const [jspdfMod, html2canvasMod] = await Promise.all([
        import('jspdf'),
        import('html2canvas')
      ]);

      const jsPDF = jspdfMod.default || jspdfMod.jsPDF || jspdfMod;
      const html2canvas = html2canvasMod.default || html2canvasMod;

      const element = reportRef.current;
      if (!element) return;

      document.body.classList.add('is-downloading');
      await new Promise(resolve => setTimeout(resolve, 300));

      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
        windowWidth: 1200,
      });

      document.body.classList.remove('is-downloading');

      const imgData = canvas.toDataURL('image/png', 1.0);
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      const pageHeight = pdf.internal.pageSize.getHeight();
      let heightLeft = pdfHeight;
      let position = 0;

      pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight, undefined, 'FAST');
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - pdfHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight, undefined, 'FAST');
        heightLeft -= pageHeight;
      }

      const filename = `Financial_Report_${periodFileSuffix}.pdf`;
      pdf.save(filename);
    } catch (err) {
      console.error('PDF Generation Error:', err);
      document.body.classList.remove('is-downloading');
      toast.error('Could not generate PDF: ' + err.message);
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadCategoryPDF = (category) => {
    const fmtAmt = (val) => Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    if (category === 'rental') {
      const cols = ['DATE', 'INV / REF#', 'CUSTOMER', 'TOOLS / ITEMS', 'STATUS', 'AMOUNT (LKR)'];
      const rows = [
        ...stats.fBookings.map((b) => ({
          DATE: toLocalYMD(b.date || b.createdAt || b.pickupDate) || '—',
          'INV / REF#': b.invoiceNo || b.bookingId || '—',
          CUSTOMER: b.clientName || '—',
          'TOOLS / ITEMS': formatBookingItemsLabel(b),
          STATUS: b.status || 'Confirmed',
          'AMOUNT (LKR)': fmtAmt(b.totalAmount || b.amount)
        })),
        ...stats.fHires.map((h) => ({
          DATE: toLocalYMD(h.date || h.createdAt) || '—',
          'INV / REF#': h.billNumber || '—',
          CUSTOMER: h.client || '—',
          'TOOLS / ITEMS': h.tool || h.vehicle || 'Hire',
          STATUS: h.status || 'Completed',
          'AMOUNT (LKR)': fmtAmt(h.totalAmount || h.billAmount)
        }))
      ];
      if (rows.length === 0) {
        rows.push({ DATE: '—', 'INV / REF#': '—', CUSTOMER: 'No rental revenue records for this period', 'TOOLS / ITEMS': '—', STATUS: '—', 'AMOUNT (LKR)': '0.00' });
      }
      rows.push({
        DATE: 'TOTAL',
        'INV / REF#': `${stats.fHires.length + stats.fBookings.length} Entries`,
        CUSTOMER: '',
        'TOOLS / ITEMS': '',
        STATUS: 'TOTAL REVENUE',
        'AMOUNT (LKR)': `LKR ${fmtAmt(stats.totalRentalRevenue)}`
      });
      generateGenericReportPDF(`Rental Revenue Report — ${periodLabel}`, cols, rows);
      return;
    }

    if (category === 'extraIncome') {
      const cols = ['DATE', 'CATEGORY', 'DESCRIPTION', 'CLIENT', 'METHOD', 'AMOUNT (LKR)'];
      const rows = stats.fExtraIncome.map((r) => ({
        DATE: toLocalYMD(r.date || r.createdAt) || '—',
        CATEGORY: r.category || 'Extra Income',
        DESCRIPTION: r.description || r.note || '—',
        CLIENT: r.client || '—',
        METHOD: r.paymentMethod || 'Cash',
        'AMOUNT (LKR)': fmtAmt(r.amount)
      }));
      if (rows.length === 0) {
        rows.push({ DATE: '—', CATEGORY: '—', DESCRIPTION: 'No extra income records for this period', CLIENT: '—', METHOD: '—', 'AMOUNT (LKR)': '0.00' });
      }
      rows.push({
        DATE: 'TOTAL',
        CATEGORY: `${stats.fExtraIncome.length} Entries`,
        DESCRIPTION: '',
        CLIENT: '',
        METHOD: 'TOTAL EXTRA INCOME',
        'AMOUNT (LKR)': `LKR ${fmtAmt(stats.totalExtraIncome)}`
      });
      generateGenericReportPDF(`Extra Income Report — ${periodLabel}`, cols, rows);
      return;
    }

    if (category === 'payments') {
      const cols = ['DATE', 'INV / REF#', 'CUSTOMER', 'TOOL / ITEM', 'METHOD', 'AMOUNT (LKR)'];
      const rows = stats.fPayments.map((p) => ({
        DATE: toLocalYMD(p.date || p.createdAt) || '—',
        'INV / REF#': p.invoiceNo || '—',
        CUSTOMER: p.client || '—',
        'TOOL / ITEM': p.tool || '—',
        METHOD: p.paymentMethod || 'Cash',
        'AMOUNT (LKR)': fmtAmt(p.takenAmount || p.paidAmount)
      }));
      if (rows.length === 0) {
        rows.push({ DATE: '—', 'INV / REF#': '—', CUSTOMER: 'No payments received for this period', 'TOOL / ITEM': '—', METHOD: '—', 'AMOUNT (LKR)': '0.00' });
      }
      rows.push({
        DATE: 'TOTAL',
        'INV / REF#': `${stats.fPayments.length} Entries`,
        CUSTOMER: '',
        'TOOL / ITEM': '',
        METHOD: 'TOTAL RECEIVED',
        'AMOUNT (LKR)': `LKR ${fmtAmt(stats.totalPayments)}`
      });
      generateGenericReportPDF(`Payments Received Report — ${periodLabel}`, cols, rows);
      return;
    }

    if (category === 'salaries') {
      const cols = ['PERIOD / DATE', 'EMPLOYEE', 'BASIC (LKR)', 'ALLOWANCES / OT', 'DEDUCTIONS', 'NET PAY (LKR)'];
      const rows = stats.fSalaries.map((s) => {
        const extras = (Number(s.dailyAllowance) || 0) + (Number(s.hourlyEarnings) || 0) + (Number(s.incentive) || 0) + (Number(s.attendanceBonus) || 0);
        const deductions = (Number(s.advance) || 0) + (Number(s.attendancePenalty) || 0);
        return {
          'PERIOD / DATE': s.paymentDate ? `${s.month || ''} (${toLocalYMD(s.paymentDate)})`.trim() : (s.month || '—'),
          EMPLOYEE: s.employee || '—',
          'BASIC (LKR)': fmtAmt(s.basic),
          'ALLOWANCES / OT': fmtAmt(extras),
          DEDUCTIONS: fmtAmt(deductions),
          'NET PAY (LKR)': fmtAmt(s.netPay)
        };
      });
      if (rows.length === 0) {
        rows.push({ 'PERIOD / DATE': '—', EMPLOYEE: 'No staff wage records for this period', 'BASIC (LKR)': '0.00', 'ALLOWANCES / OT': '0.00', DEDUCTIONS: '0.00', 'NET PAY (LKR)': '0.00' });
      }
      rows.push({
        'PERIOD / DATE': 'TOTAL',
        EMPLOYEE: `${stats.fSalaries.length} Payments`,
        'BASIC (LKR)': '',
        'ALLOWANCES / OT': '',
        DEDUCTIONS: 'TOTAL WAGES',
        'NET PAY (LKR)': `LKR ${fmtAmt(stats.totalSalary)}`
      });
      generateGenericReportPDF(`Staff Wages Report — ${periodLabel}`, cols, rows);
      return;
    }

    if (category === 'leasing') {
      const cols = ['TOOL#', 'MODEL', 'FINANCE COMPANY', 'PAID PERIOD / DATE', 'AMOUNT (LKR)'];
      const rows = stats.leaseEntries.map((l) => ({
        'TOOL#': l.toolNumber,
        MODEL: l.model,
        'FINANCE COMPANY': l.company,
        'PAID PERIOD / DATE': l.period,
        'AMOUNT (LKR)': fmtAmt(l.amount)
      }));
      if (rows.length === 0) {
        rows.push({ 'TOOL#': '—', MODEL: '—', 'FINANCE COMPANY': 'No leasing payments recorded for this period', 'PAID PERIOD / DATE': '—', 'AMOUNT (LKR)': '0.00' });
      }
      rows.push({
        'TOOL#': 'TOTAL',
        MODEL: `${stats.leaseEntries.length} Installments`,
        'FINANCE COMPANY': '',
        'PAID PERIOD / DATE': 'TOTAL LEASING',
        'AMOUNT (LKR)': `LKR ${fmtAmt(stats.totalLeasing)}`
      });
      generateGenericReportPDF(`Leasing Payments Report — ${periodLabel}`, cols, rows);
      return;
    }

    if (category === 'expenses') {
      const cols = ['DATE', 'CATEGORY', 'DESCRIPTION', 'METHOD', 'AMOUNT (LKR)'];
      const rows = stats.fExpenses.map((e) => ({
        DATE: toLocalYMD(e.date || e.createdAt) || '—',
        CATEGORY: e.category || 'Expense',
        DESCRIPTION: e.description || e.note || '—',
        METHOD: e.paymentMethod || 'Cash',
        'AMOUNT (LKR)': fmtAmt(e.amount)
      }));
      if (rows.length === 0) {
        rows.push({ DATE: '—', CATEGORY: '—', DESCRIPTION: 'No expense records for this period', METHOD: '—', 'AMOUNT (LKR)': '0.00' });
      }
      rows.push({
        DATE: 'TOTAL',
        CATEGORY: `${stats.fExpenses.length} Entries`,
        DESCRIPTION: '',
        METHOD: 'TOTAL EXPENSES',
        'AMOUNT (LKR)': `LKR ${fmtAmt(stats.totalOtherExp)}`
      });
      generateGenericReportPDF(`Other Expenses Report — ${periodLabel}`, cols, rows);
    }
  };

  const handleExportExcel = () => {
    const rows = [
      ['Financial Report & Analytics'],
      ['Period', periodLabel],
      ['Generated', new Date().toLocaleString()],
      ['Currency', 'LKR'],
      [],
      ['Summary'],
      ['Total Revenue', stats.totalIncome],
      ['Total Outgoings', stats.totalExpense],
      ['Rental Revenue', stats.totalRentalRevenue],
      ['Payments Received', stats.totalPayments],
      ['Cash Balance', stats.cashBalance],
      ['Net Profit / Loss', stats.netProfit],
      [],
      ['Income & Expense Breakdown'],
      ['Category', 'Type', 'Amount (LKR)', '% of Revenue'],
      ['Rental Revenue', 'Income', stats.totalRentalRevenue, stats.totalIncome > 0 ? ((stats.totalRentalRevenue / stats.totalIncome) * 100).toFixed(1) + '%' : ''],
      ['Extra Income', 'Income', stats.totalExtraIncome, stats.totalIncome > 0 ? ((stats.totalExtraIncome / stats.totalIncome) * 100).toFixed(1) + '%' : ''],
      ['Payments Received', 'Info', stats.totalPayments, ''],
      ...Object.entries(stats.paymentsByMethod).filter(([_, amt]) => amt > 0).map(([m, amt]) => [
        `  -> ${m}`, 'Info', amt, stats.totalPayments > 0 ? ((amt / stats.totalPayments) * 100).toFixed(1) + '%' : ''
      ]),
      ['Staff Wages', 'Expense', -stats.totalSalary, stats.totalIncome > 0 ? ((stats.totalSalary / stats.totalIncome) * 100).toFixed(1) + '%' : ''],
      ['Leasing Payments', 'Expense', -stats.totalLeasing, stats.totalIncome > 0 ? ((stats.totalLeasing / stats.totalIncome) * 100).toFixed(1) + '%' : ''],
      ['Other Expenses', 'Expense', -stats.totalOtherExp, stats.totalIncome > 0 ? ((stats.totalOtherExp / stats.totalIncome) * 100).toFixed(1) + '%' : ''],
      ['Net Profit / Loss', '', stats.netProfit, stats.totalIncome > 0 ? ((stats.netProfit / stats.totalIncome) * 100).toFixed(1) + '%' : '']
    ];

    let csvContent = "data:text/csv;charset=utf-8," 
      + rows.map(e => e.join(",")).join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Financial_Report_${periodFileSuffix}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) {
    return (
      <div className="report-loading">
        <div className="spinner"></div>
        <p>Loading financial data...</p>
      </div>
    );
  }

  return (
    <div className="report-container">
      {/* Dynamic Action Controls */}
      <div className="report-controls">
        <div className="control-group">
          <div className="select-wrapper">
            <Calendar size={18} />
            <select
              value={selectedMonth}
              onChange={e => {
                setSelectedDate('');
                setSelectedMonth(e.target.value);
              }}
            >
              <option value="All">All Months</option>
              {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>

          <div className="select-wrapper">
            <Filter size={18} />
            <select
              value={selectedYear}
              onChange={e => {
                setSelectedDate('');
                setSelectedYear(e.target.value);
              }}
            >
              {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>

          <div className="date-filter-group">
            <div className="select-wrapper date-input-wrapper">
              <Calendar size={18} />
              <input
                type="date"
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                title="Filter by specific day"
                aria-label="Daily filter"
              />
            </div>
            <button
              type="button"
              className={`daily-quick-btn ${selectedDate === toLocalYMD(new Date()) ? 'active' : ''}`}
              onClick={() => setSelectedDate(toLocalYMD(new Date()))}
              title="Show today's report"
            >
              Today
            </button>
            {selectedDate && (
              <button
                type="button"
                className="daily-clear-btn"
                onClick={() => setSelectedDate('')}
                title="Clear daily filter"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="report-divider" />

        <div className="report-actions-group">
          <button className="secondary-btn" onClick={() => fetchAll(false)} title="Refresh Data" style={{ height: '40px', padding: '0 12px', gap: '6px' }}>
            <RefreshCw size={15} className={refreshing ? 'spinner' : ''} />
            <span style={{ fontSize: '0.82rem', fontWeight: '700' }}>{refreshing ? 'Reloading...' : 'Refresh'}</span>
          </button>

          <div className="report-export-group">
            <button className="download-btn-premium btn-excel btn-glow" onClick={handleExportExcel} disabled={downloading}>
              <FileText size={16} />
              <span>Export CSV</span>
            </button>
            <button className="download-btn-premium btn-pdf btn-glow" onClick={handleDownload} disabled={downloading}>
              <Download size={16} />
              <span>{downloading ? 'Preparing PDF...' : 'Download PDF'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Report Document Sheet */}
      <div id="report-document" ref={reportRef}>
        {/* Document Corporate Header */}
        <div className="report-header">
          <div className="report-header-left">
            <img src={settings?.logo || logoUrl} alt="Company Logo" className="report-logo" />
            <div className="report-title">
              <h2>{settings?.companyName || 'LIONS ENGINEERING & TOOL CENTER'}</h2>
              <p>Industrial Machinery, Tools &amp; Logistics ERP</p>
            </div>
          </div>
          <div className="report-contact-info">
            <strong>{settings?.companyName || 'LIONS ENGINEERING & TOOL CENTER'}</strong><br />
            {settings?.address || 'No: 100/31/C/1, Weralupitiya, Avissawella.'}<br />
            {settings?.email || 'lionsengineeringcompany@gmail.com'}<br />
            {Array.isArray(settings?.phones) && settings?.phones.length > 0 ? settings.phones.slice(0, 2).join(' | ') : '074 1620948'}
          </div>
        </div>
        
        <div className="report-divider-line" />

        {/* Report Metadata Block */}
        <div className="report-meta-section">
          <h3 className="report-doc-title">Statement of Accounts</h3>
          <div className="report-meta-details">
            <div>Reporting Period: <strong>{periodLabel}</strong></div>
            <div>Generated: <strong>{new Date().toLocaleDateString()} {new Date().toLocaleTimeString()}</strong></div>
            <div>Currency: <strong>LKR</strong></div>
          </div>
        </div>

        {/* Premium High-Fidelity KPI Cards */}
        <div className="report-kpi-grid">
          <div className="kpi-card income" style={{ '--kpi-color': '#10B981' }}>
            <div className="kpi-icon-wrapper">
              <TrendingUp size={20} />
            </div>
            <div className="kpi-label">Total Revenue</div>
            <div className="kpi-value">LKR {stats.totalIncome.toLocaleString()}</div>
            <div className="kpi-sub">Rentals + Extra Income</div>
          </div>

          <div className="kpi-card expense" style={{ '--kpi-color': '#EF4444' }}>
            <div className="kpi-icon-wrapper">
              <TrendingDown size={20} />
            </div>
            <div className="kpi-label">Total Outgoings</div>
            <div className="kpi-value">LKR {stats.totalExpense.toLocaleString()}</div>
            <div className="kpi-sub">Wages, Leases &amp; Expenses</div>
          </div>

          <div className={`kpi-card profit ${stats.netProfit >= 0 ? '' : 'loss'}`} 
               style={{ '--kpi-color': stats.netProfit >= 0 ? '#10B981' : '#EF4444' }}>
            <div className="kpi-icon-wrapper">
              {stats.netProfit >= 0 ? <ArrowUpRight size={20} /> : <ArrowDownRight size={20} />}
            </div>
            <div className="kpi-label">Net Profit / Loss</div>
            <div className="kpi-value">LKR {stats.netProfit.toLocaleString()}</div>
            <div className="kpi-sub">Accrued Profit Margin</div>
          </div>

          <div className="kpi-card cash" style={{ '--kpi-color': '#2563EB' }}>
            <div className="kpi-icon-wrapper">
              <Package size={20} />
            </div>
            <div className="kpi-label">Rental Revenue</div>
            <div className="kpi-value">LKR {stats.totalRentalRevenue.toLocaleString()}</div>
            <div className="kpi-sub">{stats.fHires.length + stats.fBookings.length} Active Work Entries</div>
          </div>

          <div className="kpi-card cash" style={{ '--kpi-color': '#8B5CF6' }}>
            <div className="kpi-icon-wrapper">
              <Coins size={20} />
            </div>
            <div className="kpi-label">Payments Received</div>
            <div className="kpi-value">LKR {stats.totalPayments.toLocaleString()}</div>
            <div className="kpi-sub">Total cash/cheque collected</div>
          </div>

          <div className="kpi-card cash" style={{ '--kpi-color': '#F59E0B' }}>
            <div className="kpi-icon-wrapper">
              <Wallet size={20} />
            </div>
            <div className="kpi-label">Cash Balance</div>
            <div className="kpi-value">LKR {stats.cashBalance.toLocaleString()}</div>
            <div className="kpi-sub">Actual Liquid Cash on Hand</div>
          </div>
        </div>

        {/* Detailed Financial Breakdown Table */}
        <div className="report-section">
          <div className="report-section-title">Income &amp; Expense Breakdown</div>
          <div className="report-section-table-wrapper">
            <table className="breakdown-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Type</th>
                  <th>Count</th>
                  <th>Amount (LKR)</th>
                  <th>% of Revenue</th>
                  <th className="category-download-col" style={{ textAlign: 'right' }}>Report</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><span className="cat-badge cat-revenue">Rental Revenue</span></td>
                  <td>Income</td>
                  <td>{stats.fHires.length + stats.fBookings.length}</td>
                  <td className="amount-cell amount-pos">+ {stats.totalRentalRevenue.toLocaleString()}</td>
                  <td>{stats.totalIncome > 0 ? ((stats.totalRentalRevenue / stats.totalIncome) * 100).toFixed(1) + '%' : '—'}</td>
                  <td className="category-download-col" style={{ textAlign: 'right' }}>
                    <button type="button" className="category-pdf-btn" onClick={() => handleDownloadCategoryPDF('rental')}>
                      <Download size={13} /> <span>PDF</span>
                    </button>
                  </td>
                </tr>
                <tr>
                  <td><span className="cat-badge cat-revenue">Extra Income</span></td>
                  <td>Income</td>
                  <td>{stats.fExtraIncome.length}</td>
                  <td className="amount-cell amount-pos">+ {stats.totalExtraIncome.toLocaleString()}</td>
                  <td>{stats.totalIncome > 0 ? ((stats.totalExtraIncome / stats.totalIncome) * 100).toFixed(1) + '%' : '—'}</td>
                  <td className="category-download-col" style={{ textAlign: 'right' }}>
                    <button type="button" className="category-pdf-btn" onClick={() => handleDownloadCategoryPDF('extraIncome')}>
                      <Download size={13} /> <span>PDF</span>
                    </button>
                  </td>
                </tr>
                <tr>
                  <td><span className="cat-badge cat-info">Payments Received</span></td>
                  <td>Info</td>
                  <td>{stats.fPayments.length}</td>
                  <td className="amount-cell amount-pos">+ {stats.totalPayments.toLocaleString()}</td>
                  <td>—</td>
                  <td className="category-download-col" style={{ textAlign: 'right' }}>
                    <button type="button" className="category-pdf-btn" onClick={() => handleDownloadCategoryPDF('payments')}>
                      <Download size={13} /> <span>PDF</span>
                    </button>
                  </td>
                </tr>
                {Object.entries(stats.paymentsByMethod).map(([method, amount], idx) => (
                  amount > 0 ? (
                    <tr key={`pm-${idx}`} style={{ backgroundColor: 'var(--bg-main)', fontSize: '0.85rem' }}>
                      <td style={{ paddingLeft: '32px', color: 'var(--text-dim)' }}>↳ {method}</td>
                      <td style={{ color: 'var(--text-dim)' }}>Info</td>
                      <td style={{ color: 'var(--text-dim)' }}>—</td>
                      <td className="amount-cell amount-pos" style={{ opacity: 0.95 }}>+ {amount.toLocaleString()}</td>
                      <td style={{ color: 'var(--text-dim)' }}>{stats.totalPayments > 0 ? ((amount / stats.totalPayments) * 100).toFixed(1) + '%' : '—'}</td>
                      <td className="category-download-col" />
                    </tr>
                  ) : null
                ))}
                <tr>
                  <td><span className="cat-badge cat-expense">Staff Wages</span></td>
                  <td>Expense</td>
                  <td>{stats.fSalaries.length}</td>
                  <td className="amount-cell amount-neg">− {stats.totalSalary.toLocaleString()}</td>
                  <td>{stats.totalIncome > 0 ? ((stats.totalSalary / stats.totalIncome) * 100).toFixed(1) + '%' : '—'}</td>
                  <td className="category-download-col" style={{ textAlign: 'right' }}>
                    <button type="button" className="category-pdf-btn" onClick={() => handleDownloadCategoryPDF('salaries')}>
                      <Download size={13} /> <span>PDF</span>
                    </button>
                  </td>
                </tr>
                <tr>
                  <td><span className="cat-badge cat-expense">Leasing Payments</span></td>
                  <td>Expense</td>
                  <td>{data.tools.filter(t => t.hasLeasing).length} Units</td>
                  <td className="amount-cell amount-neg">− {stats.totalLeasing.toLocaleString()}</td>
                  <td>{stats.totalIncome > 0 ? ((stats.totalLeasing / stats.totalIncome) * 100).toFixed(1) + '%' : '—'}</td>
                  <td className="category-download-col" style={{ textAlign: 'right' }}>
                    <button type="button" className="category-pdf-btn" onClick={() => handleDownloadCategoryPDF('leasing')}>
                      <Download size={13} /> <span>PDF</span>
                    </button>
                  </td>
                </tr>
                <tr>
                  <td><span className="cat-badge cat-expense">Other Expenses</span></td>
                  <td>Expense</td>
                  <td>{stats.fExpenses.length}</td>
                  <td className="amount-cell amount-neg">− {stats.totalOtherExp.toLocaleString()}</td>
                  <td>{stats.totalIncome > 0 ? ((stats.totalOtherExp / stats.totalIncome) * 100).toFixed(1) + '%' : '—'}</td>
                  <td className="category-download-col" style={{ textAlign: 'right' }}>
                    <button type="button" className="category-pdf-btn" onClick={() => handleDownloadCategoryPDF('expenses')}>
                      <Download size={13} /> <span>PDF</span>
                    </button>
                  </td>
                </tr>
                <tr className="total-row">
                  <td colSpan={3}><strong>Net profit margin</strong></td>
                  <td className={`amount-cell ${stats.netProfit >= 0 ? 'amount-pos' : 'amount-neg'}`}>
                    <strong>LKR {stats.netProfit.toLocaleString()}</strong>
                  </td>
                  <td>{stats.totalIncome > 0 ? ((stats.netProfit / stats.totalIncome) * 100).toFixed(1) + '%' : '—'}</td>
                  <td className="category-download-col" />
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Split Recent Transactions Feed Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '30px' }}>
          {stats.fHires.length > 0 && (
            <div className="report-section" style={{ marginBottom: 0 }}>
              <div className="report-section-title">Recent Rental Entries</div>
              <div className="transactions-list">
                {stats.fHires.slice(0, 6).map((h, i) => (
                  <div key={i} className="txn-item">
                    <div className="txn-icon-wrapper" style={{ color: 'var(--accent)' }}>
                      <Package size={18} />
                    </div>
                    <div className="txn-info">
                      <p>{h.client || 'Customer'} — {h.tool || h.vehicle || 'Equipment'}</p>
                      <span>{h.city || 'Colombo'} · {h.date ? new Date(h.date).toLocaleDateString() : '—'}</span>
                    </div>
                    <div className="txn-amount amount-pos">
                      LKR {parseFloat(h.amount || 0).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {stats.fSalaries.length > 0 && (
            <div className="report-section" style={{ marginBottom: 0 }}>
              <div className="report-section-title">Staff Salary Payments</div>
              <div className="transactions-list">
                {stats.fSalaries.slice(0, 6).map((s, i) => (
                  <div key={i} className="txn-item">
                    <div className="txn-icon-wrapper" style={{ color: 'var(--danger)' }}>
                      <Wallet size={18} />
                    </div>
                    <div className="txn-info">
                      <p>{s.employee || 'Staff'} — {s.role || 'Wages'}</p>
                      <span>{s.month}</span>
                    </div>
                    <div className="txn-amount amount-neg">
                      LKR {parseFloat(s.netPay || 0).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Corporate Confidential Footer */}
        <div className="report-footer">
          <span>{appSettings?.companyName || 'LIONS ENGINEERING & TOOL CENTER'} Management System · CONFIDENTIAL</span>
          <span>Generated: {new Date().toLocaleDateString()} {new Date().toLocaleTimeString()}</span>
        </div>
      </div>
    </div>
  );
};

export default FinancialReport;
