import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Download, Eye, TrendingUp, TrendingDown, Wallet, FileText, RefreshCw, Package, Calendar, Filter, Coins, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import api, { hireAPI, bookingAPI, salaryAPI, paymentAPI, extraIncomeAPI, expenseAPI, toolAPI } from '../services/api';
import { generateGenericReportPDF } from '../utils/genericReportGenerator';
import Modal from './Modal';
import logoUrl from '../logo.png';
import '../styles/report.css';
import { toast } from '../utils/feedback';
import { formatDateDMY, formatDateTimeDMY } from '../utils/dateFormat';
import DateInputDMY from './DateInputDMY';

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
  const [viewingCategory, setViewingCategory] = useState(null);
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
    ? formatDateDMY(selectedDate, '')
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

  const buildCategoryReportData = (category) => {
    const fmtAmt = (val) => Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    if (category === 'rental') {
      const cols = ['DATE', 'INV / REF#', 'CUSTOMER', 'TOOLS / ITEMS', 'STATUS', 'AMOUNT (LKR)'];
      const dataRows = [
        ...stats.fBookings.map((b) => ({
          DATE: formatDateDMY(b.date || b.createdAt || b.pickupDate),
          'INV / REF#': b.invoiceNo || b.bookingId || '—',
          CUSTOMER: b.clientName || '—',
          'TOOLS / ITEMS': formatBookingItemsLabel(b),
          STATUS: b.status || 'Confirmed',
          'AMOUNT (LKR)': fmtAmt(b.totalAmount || b.amount)
        })),
        ...stats.fHires.map((h) => ({
          DATE: formatDateDMY(h.date || h.createdAt),
          'INV / REF#': h.billNumber || '—',
          CUSTOMER: h.client || '—',
          'TOOLS / ITEMS': h.tool || h.vehicle || 'Hire',
          STATUS: h.status || 'Completed',
          'AMOUNT (LKR)': fmtAmt(h.totalAmount || h.billAmount)
        }))
      ];
      return {
        title: `Rental Revenue Report — ${periodLabel}`,
        cols,
        dataRows,
        emptyText: 'No rental revenue records for this period',
        count: stats.fHires.length + stats.fBookings.length,
        countLabel: `${stats.fHires.length + stats.fBookings.length} Entries`,
        totalLabel: 'TOTAL REVENUE',
        totalAmountText: `LKR ${fmtAmt(stats.totalRentalRevenue)}`,
        isExpense: false,
        buildPdfTotalRow: () => ({
          DATE: 'TOTAL',
          'INV / REF#': `${stats.fHires.length + stats.fBookings.length} Entries`,
          CUSTOMER: '',
          'TOOLS / ITEMS': '',
          STATUS: 'TOTAL REVENUE',
          'AMOUNT (LKR)': `LKR ${fmtAmt(stats.totalRentalRevenue)}`
        })
      };
    }

    if (category === 'extraIncome') {
      const cols = ['DATE', 'CATEGORY', 'DESCRIPTION', 'CLIENT', 'METHOD', 'AMOUNT (LKR)'];
      const dataRows = stats.fExtraIncome.map((r) => ({
        DATE: formatDateDMY(r.date || r.createdAt),
        CATEGORY: r.category || 'Extra Income',
        DESCRIPTION: r.description || r.note || '—',
        CLIENT: r.client || '—',
        METHOD: r.paymentMethod || 'Cash',
        'AMOUNT (LKR)': fmtAmt(r.amount)
      }));
      return {
        title: `Extra Income Report — ${periodLabel}`,
        cols,
        dataRows,
        emptyText: 'No extra income records for this period',
        count: stats.fExtraIncome.length,
        countLabel: `${stats.fExtraIncome.length} Entries`,
        totalLabel: 'TOTAL EXTRA INCOME',
        totalAmountText: `LKR ${fmtAmt(stats.totalExtraIncome)}`,
        isExpense: false,
        buildPdfTotalRow: () => ({
          DATE: 'TOTAL',
          CATEGORY: `${stats.fExtraIncome.length} Entries`,
          DESCRIPTION: '',
          CLIENT: '',
          METHOD: 'TOTAL EXTRA INCOME',
          'AMOUNT (LKR)': `LKR ${fmtAmt(stats.totalExtraIncome)}`
        })
      };
    }

    if (category === 'payments') {
      const cols = ['DATE', 'INV / REF#', 'CUSTOMER', 'TOOL / ITEM', 'METHOD', 'AMOUNT (LKR)'];
      const dataRows = stats.fPayments.map((p) => ({
        DATE: formatDateDMY(p.date || p.createdAt),
        'INV / REF#': p.invoiceNo || '—',
        CUSTOMER: p.client || '—',
        'TOOL / ITEM': p.tool || '—',
        METHOD: p.paymentMethod || 'Cash',
        'AMOUNT (LKR)': fmtAmt(p.takenAmount || p.paidAmount)
      }));
      return {
        title: `Payments Received Report — ${periodLabel}`,
        cols,
        dataRows,
        emptyText: 'No payments received for this period',
        count: stats.fPayments.length,
        countLabel: `${stats.fPayments.length} Entries`,
        totalLabel: 'TOTAL RECEIVED',
        totalAmountText: `LKR ${fmtAmt(stats.totalPayments)}`,
        isExpense: false,
        buildPdfTotalRow: () => ({
          DATE: 'TOTAL',
          'INV / REF#': `${stats.fPayments.length} Entries`,
          CUSTOMER: '',
          'TOOL / ITEM': '',
          METHOD: 'TOTAL RECEIVED',
          'AMOUNT (LKR)': `LKR ${fmtAmt(stats.totalPayments)}`
        })
      };
    }

    if (category === 'salaries') {
      const cols = ['PERIOD / DATE', 'EMPLOYEE', 'BASIC (LKR)', 'ALLOWANCES / OT', 'DEDUCTIONS', 'NET PAY (LKR)'];
      const dataRows = stats.fSalaries.map((s) => {
        const extras = (Number(s.dailyAllowance) || 0) + (Number(s.hourlyEarnings) || 0) + (Number(s.incentive) || 0) + (Number(s.attendanceBonus) || 0);
        const deductions = (Number(s.advance) || 0) + (Number(s.attendancePenalty) || 0);
        return {
          'PERIOD / DATE': s.paymentDate ? `${s.month || ''} (${formatDateDMY(s.paymentDate)})`.trim() : (s.month || '—'),
          EMPLOYEE: s.employee || '—',
          'BASIC (LKR)': fmtAmt(s.basic),
          'ALLOWANCES / OT': fmtAmt(extras),
          DEDUCTIONS: fmtAmt(deductions),
          'NET PAY (LKR)': fmtAmt(s.netPay)
        };
      });
      return {
        title: `Staff Wages Report — ${periodLabel}`,
        cols,
        dataRows,
        emptyText: 'No staff wage records for this period',
        count: stats.fSalaries.length,
        countLabel: `${stats.fSalaries.length} Payments`,
        totalLabel: 'TOTAL WAGES',
        totalAmountText: `LKR ${fmtAmt(stats.totalSalary)}`,
        isExpense: true,
        buildPdfTotalRow: () => ({
          'PERIOD / DATE': 'TOTAL',
          EMPLOYEE: `${stats.fSalaries.length} Payments`,
          'BASIC (LKR)': '',
          'ALLOWANCES / OT': '',
          DEDUCTIONS: 'TOTAL WAGES',
          'NET PAY (LKR)': `LKR ${fmtAmt(stats.totalSalary)}`
        })
      };
    }

    if (category === 'leasing') {
      const cols = ['TOOL#', 'MODEL', 'FINANCE COMPANY', 'PAID PERIOD / DATE', 'AMOUNT (LKR)'];
      const dataRows = stats.leaseEntries.map((l) => ({
        'TOOL#': l.toolNumber,
        MODEL: l.model,
        'FINANCE COMPANY': l.company,
        'PAID PERIOD / DATE': l.period,
        'AMOUNT (LKR)': fmtAmt(l.amount)
      }));
      return {
        title: `Leasing Payments Report — ${periodLabel}`,
        cols,
        dataRows,
        emptyText: 'No leasing payments recorded for this period',
        count: stats.leaseEntries.length,
        countLabel: `${stats.leaseEntries.length} Installments`,
        totalLabel: 'TOTAL LEASING',
        totalAmountText: `LKR ${fmtAmt(stats.totalLeasing)}`,
        isExpense: true,
        buildPdfTotalRow: () => ({
          'TOOL#': 'TOTAL',
          MODEL: `${stats.leaseEntries.length} Installments`,
          'FINANCE COMPANY': '',
          'PAID PERIOD / DATE': 'TOTAL LEASING',
          'AMOUNT (LKR)': `LKR ${fmtAmt(stats.totalLeasing)}`
        })
      };
    }

    if (category === 'expenses') {
      const cols = ['DATE', 'CATEGORY', 'DESCRIPTION', 'METHOD', 'AMOUNT (LKR)'];
      const dataRows = stats.fExpenses.map((e) => ({
        DATE: formatDateDMY(e.date || e.createdAt),
        CATEGORY: e.category || 'Expense',
        DESCRIPTION: e.description || e.note || '—',
        METHOD: e.paymentMethod || 'Cash',
        'AMOUNT (LKR)': fmtAmt(e.amount)
      }));
      return {
        title: `Other Expenses Report — ${periodLabel}`,
        cols,
        dataRows,
        emptyText: 'No expense records for this period',
        count: stats.fExpenses.length,
        countLabel: `${stats.fExpenses.length} Entries`,
        totalLabel: 'TOTAL EXPENSES',
        totalAmountText: `LKR ${fmtAmt(stats.totalOtherExp)}`,
        isExpense: true,
        buildPdfTotalRow: () => ({
          DATE: 'TOTAL',
          CATEGORY: `${stats.fExpenses.length} Entries`,
          DESCRIPTION: '',
          METHOD: 'TOTAL EXPENSES',
          'AMOUNT (LKR)': `LKR ${fmtAmt(stats.totalOtherExp)}`
        })
      };
    }

    return null;
  };

  const handleDownloadCategoryPDF = (category) => {
    const report = buildCategoryReportData(category);
    if (!report) return;
    const rows = [...report.dataRows];
    if (rows.length === 0) {
      const emptyRow = Object.fromEntries(report.cols.map((col, idx) => [col, idx === 2 ? report.emptyText : col.includes('LKR') ? '0.00' : '—']));
      rows.push(emptyRow);
    }
    rows.push(report.buildPdfTotalRow());
    generateGenericReportPDF(report.title, report.cols, rows);
  };

  const renderCategoryActions = (categoryKey) => (
    <div className="bd-report-actions">
      <button
        type="button"
        className="category-view-btn"
        onClick={() => setViewingCategory(categoryKey)}
        title="View Details"
      >
        <Eye size={13} /> <span>View</span>
      </button>
      <button
        type="button"
        className="category-pdf-btn"
        onClick={() => handleDownloadCategoryPDF(categoryKey)}
        title="Download PDF"
      >
        <Download size={13} /> <span>PDF</span>
      </button>
    </div>
  );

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
            <DateInputDMY
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              style={{ width: '150px' }}
              title="Filter by specific day"
              aria-label="Daily filter"
            />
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
            <div>Generated: <strong>{formatDateTimeDMY(new Date())}</strong></div>
            <div>Currency: <strong>LKR</strong></div>
          </div>
        </div>

        {/* Compact Executive KPI Cards */}
        <div className="report-kpi-grid">
          <div className="kpi-card income" style={{ '--kpi-color': '#10B981' }}>
            <div className="kpi-card-top">
              <div className="kpi-label">Total Revenue</div>
              <div className="kpi-icon-wrapper">
                <TrendingUp size={17} />
              </div>
            </div>
            <div className="kpi-value">LKR {stats.totalIncome.toLocaleString()}</div>
            <div className="kpi-sub">Rentals + Extra Income</div>
          </div>

          <div className="kpi-card expense" style={{ '--kpi-color': '#EF4444' }}>
            <div className="kpi-card-top">
              <div className="kpi-label">Total Outgoings</div>
              <div className="kpi-icon-wrapper">
                <TrendingDown size={17} />
              </div>
            </div>
            <div className="kpi-value">LKR {stats.totalExpense.toLocaleString()}</div>
            <div className="kpi-sub">Wages, Leases &amp; Expenses</div>
          </div>

          <div
            className={`kpi-card profit ${stats.netProfit >= 0 ? '' : 'loss'}`}
            style={{ '--kpi-color': stats.netProfit >= 0 ? '#10B981' : '#EF4444' }}
          >
            <div className="kpi-card-top">
              <div className="kpi-label">Net Profit / Loss</div>
              <div className="kpi-icon-wrapper">
                {stats.netProfit >= 0 ? <ArrowUpRight size={17} /> : <ArrowDownRight size={17} />}
              </div>
            </div>
            <div className="kpi-value">LKR {stats.netProfit.toLocaleString()}</div>
            <div className="kpi-sub">Accrued Profit Margin</div>
          </div>

          <div className="kpi-card cash" style={{ '--kpi-color': '#2563EB' }}>
            <div className="kpi-card-top">
              <div className="kpi-label">Rental Revenue</div>
              <div className="kpi-icon-wrapper">
                <Package size={17} />
              </div>
            </div>
            <div className="kpi-value">LKR {stats.totalRentalRevenue.toLocaleString()}</div>
            <div className="kpi-sub">{stats.fHires.length + stats.fBookings.length} Active Work Entries</div>
          </div>

          <div className="kpi-card cash" style={{ '--kpi-color': '#8B5CF6' }}>
            <div className="kpi-card-top">
              <div className="kpi-label">Payments Received</div>
              <div className="kpi-icon-wrapper">
                <Coins size={17} />
              </div>
            </div>
            <div className="kpi-value">LKR {stats.totalPayments.toLocaleString()}</div>
            <div className="kpi-sub">Total cash/cheque collected</div>
          </div>

          <div className="kpi-card cash" style={{ '--kpi-color': '#F59E0B' }}>
            <div className="kpi-card-top">
              <div className="kpi-label">Cash Balance</div>
              <div className="kpi-icon-wrapper">
                <Wallet size={17} />
              </div>
            </div>
            <div className="kpi-value">LKR {stats.cashBalance.toLocaleString()}</div>
            <div className="kpi-sub">Actual Liquid Cash on Hand</div>
          </div>
        </div>

        {/* Detailed Financial Breakdown Chart & Table */}
        <div className="report-section">
          <div className="report-section-title">Income &amp; Expense Breakdown</div>

          {(() => {
            const totalIn = Math.max(0, stats.totalIncome || 0);
            const totalOut = Math.max(0, stats.totalExpense || 0);
            const maxScale = Math.max(totalIn, totalOut, 1);
            const rentalPctOfMax = (Math.max(0, stats.totalRentalRevenue || 0) / maxScale) * 100;
            const extraPctOfMax = (Math.max(0, stats.totalExtraIncome || 0) / maxScale) * 100;
            const salaryPctOfMax = (Math.max(0, stats.totalSalary || 0) / maxScale) * 100;
            const leasingPctOfMax = (Math.max(0, stats.totalLeasing || 0) / maxScale) * 100;
            const otherExpPctOfMax = (Math.max(0, stats.totalOtherExp || 0) / maxScale) * 100;
            const marginPct = totalIn > 0 ? (stats.netProfit / totalIn) * 100 : 0;

            return (
              <div className="pl-chart-card">
                <div className="pl-chart-header">
                  <div>
                    <h4 className="pl-chart-title">Revenue vs Outgoings Overview</h4>
                    <p className="pl-chart-sub">Proportional income, expense &amp; margin performance</p>
                  </div>
                  <span className={`pl-margin-pill ${stats.netProfit >= 0 ? 'is-pos' : 'is-neg'}`}>
                    {stats.netProfit >= 0 ? '+' : ''}{marginPct.toFixed(1)}% Net Margin
                  </span>
                </div>

                <div className="pl-bars-stack">
                  <div className="pl-bar-row">
                    <div className="pl-bar-meta">
                      <span className="pl-bar-label">Total Revenue</span>
                      <strong className="pl-bar-amount is-pos">LKR {totalIn.toLocaleString()}</strong>
                    </div>
                    <div className="pl-bar-track">
                      {rentalPctOfMax > 0 && (
                        <div className="pl-bar-seg is-rental" style={{ width: `${Math.min(100, rentalPctOfMax)}%` }} title={`Rental Revenue: LKR ${stats.totalRentalRevenue.toLocaleString()}`} />
                      )}
                      {extraPctOfMax > 0 && (
                        <div className="pl-bar-seg is-extra" style={{ width: `${Math.min(100 - Math.min(100, rentalPctOfMax), extraPctOfMax)}%` }} title={`Extra Income: LKR ${stats.totalExtraIncome.toLocaleString()}`} />
                      )}
                    </div>
                  </div>

                  <div className="pl-bar-row">
                    <div className="pl-bar-meta">
                      <span className="pl-bar-label">Total Outgoings</span>
                      <strong className="pl-bar-amount is-neg">LKR {totalOut.toLocaleString()}</strong>
                    </div>
                    <div className="pl-bar-track">
                      {salaryPctOfMax > 0 && (
                        <div className="pl-bar-seg is-salary" style={{ width: `${Math.min(100, salaryPctOfMax)}%` }} title={`Staff Wages: LKR ${stats.totalSalary.toLocaleString()}`} />
                      )}
                      {leasingPctOfMax > 0 && (
                        <div className="pl-bar-seg is-leasing" style={{ width: `${Math.min(100, leasingPctOfMax)}%` }} title={`Leasing: LKR ${stats.totalLeasing.toLocaleString()}`} />
                      )}
                      {otherExpPctOfMax > 0 && (
                        <div className="pl-bar-seg is-other-exp" style={{ width: `${Math.min(100, otherExpPctOfMax)}%` }} title={`Other Expenses: LKR ${stats.totalOtherExp.toLocaleString()}`} />
                      )}
                    </div>
                  </div>
                </div>

                <div className="pl-chart-legend">
                  <span className="pl-legend-item"><i className="pl-dot is-rental" /> Rental Revenue</span>
                  <span className="pl-legend-item"><i className="pl-dot is-extra" /> Extra Income</span>
                  <span className="pl-legend-item"><i className="pl-dot is-salary" /> Staff Wages</span>
                  <span className="pl-legend-item"><i className="pl-dot is-leasing" /> Leasing</span>
                  <span className="pl-legend-item"><i className="pl-dot is-other-exp" /> Other Expenses</span>
                </div>
              </div>
            );
          })()}

          <div className="report-section-table-wrapper">
            <table className="breakdown-table is-pro">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Type</th>
                  <th style={{ textAlign: 'center' }}>Count</th>
                  <th style={{ textAlign: 'right' }}>Amount (LKR)</th>
                  <th>Share of Revenue</th>
                  <th className="category-download-col" style={{ textAlign: 'right' }}>Report</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const pctBar = (value, total, tone) => {
                    if (!total || total <= 0) {
                      return (
                        <div className="bd-share-wrap">
                          <div className="bd-share-track"><div className="bd-share-fill" style={{ width: '0%' }} /></div>
                          <span className="bd-share-pct">—</span>
                        </div>
                      );
                    }
                    const rawPct = (value / total) * 100;
                    const clamped = Math.min(100, Math.max(0, rawPct));
                    return (
                      <div className="bd-share-wrap">
                        <div className="bd-share-track">
                          <div className={`bd-share-fill ${tone}`} style={{ width: `${clamped}%` }} />
                        </div>
                        <span className="bd-share-pct">{rawPct.toFixed(1)}%</span>
                      </div>
                    );
                  };

                  return (
                    <>
                      <tr>
                        <td>
                          <span className="bd-cat-cell">
                            <span className="bd-cat-dot is-rental" />
                            <span>Rental Revenue</span>
                          </span>
                        </td>
                        <td><span className="bd-type-pill is-income">Income</span></td>
                        <td className="bd-count-cell">{stats.fHires.length + stats.fBookings.length}</td>
                        <td className="amount-cell amount-pos is-num">+ {stats.totalRentalRevenue.toLocaleString()}</td>
                        <td>{pctBar(stats.totalRentalRevenue, stats.totalIncome, 'is-rental')}</td>
                        <td className="category-download-col" style={{ textAlign: 'right' }}>
                          {renderCategoryActions('rental')}
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <span className="bd-cat-cell">
                            <span className="bd-cat-dot is-extra" />
                            <span>Extra Income</span>
                          </span>
                        </td>
                        <td><span className="bd-type-pill is-income">Income</span></td>
                        <td className="bd-count-cell">{stats.fExtraIncome.length}</td>
                        <td className="amount-cell amount-pos is-num">+ {stats.totalExtraIncome.toLocaleString()}</td>
                        <td>{pctBar(stats.totalExtraIncome, stats.totalIncome, 'is-extra')}</td>
                        <td className="category-download-col" style={{ textAlign: 'right' }}>
                          {renderCategoryActions('extraIncome')}
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <span className="bd-cat-cell">
                            <span className="bd-cat-dot is-info" />
                            <span>Payments Received</span>
                          </span>
                        </td>
                        <td><span className="bd-type-pill is-info">Cashflow</span></td>
                        <td className="bd-count-cell">{stats.fPayments.length}</td>
                        <td className="amount-cell amount-pos is-num">+ {stats.totalPayments.toLocaleString()}</td>
                        <td><span className="bd-share-pct">—</span></td>
                        <td className="category-download-col" style={{ textAlign: 'right' }}>
                          {renderCategoryActions('payments')}
                        </td>
                      </tr>
                      {Object.entries(stats.paymentsByMethod).map(([method, amount], idx) => (
                        amount > 0 ? (
                          <tr key={`pm-${idx}`} className="bd-sub-row">
                            <td className="bd-sub-cat">
                              <span className="bd-tree-line" />
                              <span>{method}</span>
                            </td>
                            <td><span className="bd-type-pill is-subtle">Method</span></td>
                            <td className="bd-count-cell" style={{ color: 'var(--text-dim)' }}>—</td>
                            <td className="amount-cell amount-pos is-num" style={{ opacity: 0.9 }}>+ {amount.toLocaleString()}</td>
                            <td>{pctBar(amount, stats.totalPayments, 'is-info')}</td>
                            <td className="category-download-col" />
                          </tr>
                        ) : null
                      ))}
                      <tr>
                        <td>
                          <span className="bd-cat-cell">
                            <span className="bd-cat-dot is-salary" />
                            <span>Staff Wages</span>
                          </span>
                        </td>
                        <td><span className="bd-type-pill is-expense">Expense</span></td>
                        <td className="bd-count-cell">{stats.fSalaries.length}</td>
                        <td className="amount-cell amount-neg is-num">− {stats.totalSalary.toLocaleString()}</td>
                        <td>{pctBar(stats.totalSalary, stats.totalIncome, 'is-expense')}</td>
                        <td className="category-download-col" style={{ textAlign: 'right' }}>
                          {renderCategoryActions('salaries')}
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <span className="bd-cat-cell">
                            <span className="bd-cat-dot is-leasing" />
                            <span>Leasing Payments</span>
                          </span>
                        </td>
                        <td><span className="bd-type-pill is-expense">Expense</span></td>
                        <td className="bd-count-cell">{data.tools.filter(t => t.hasLeasing).length} Units</td>
                        <td className="amount-cell amount-neg is-num">− {stats.totalLeasing.toLocaleString()}</td>
                        <td>{pctBar(stats.totalLeasing, stats.totalIncome, 'is-expense')}</td>
                        <td className="category-download-col" style={{ textAlign: 'right' }}>
                          {renderCategoryActions('leasing')}
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <span className="bd-cat-cell">
                            <span className="bd-cat-dot is-other-exp" />
                            <span>Other Expenses</span>
                          </span>
                        </td>
                        <td><span className="bd-type-pill is-expense">Expense</span></td>
                        <td className="bd-count-cell">{stats.fExpenses.length}</td>
                        <td className="amount-cell amount-neg is-num">− {stats.totalOtherExp.toLocaleString()}</td>
                        <td>{pctBar(stats.totalOtherExp, stats.totalIncome, 'is-expense')}</td>
                        <td className="category-download-col" style={{ textAlign: 'right' }}>
                          {renderCategoryActions('expenses')}
                        </td>
                      </tr>
                      <tr className="total-row">
                        <td colSpan={3}>
                          <div className="bd-total-label">
                            <strong>Net Profit Margin</strong>
                            <span>Total Revenue minus Total Outgoings</span>
                          </div>
                        </td>
                        <td className={`amount-cell is-num ${stats.netProfit >= 0 ? 'amount-pos' : 'amount-neg'}`}>
                          <strong>LKR {stats.netProfit.toLocaleString()}</strong>
                        </td>
                        <td>
                          <span className={`pl-margin-pill ${stats.netProfit >= 0 ? 'is-pos' : 'is-neg'}`}>
                            {stats.totalIncome > 0 ? ((stats.netProfit / stats.totalIncome) * 100).toFixed(1) + '%' : '—'}
                          </span>
                        </td>
                        <td className="category-download-col" />
                      </tr>
                    </>
                  );
                })()}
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
                      <span>{h.city || 'Colombo'} · {formatDateDMY(h.date)}</span>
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
          <span>Generated: {formatDateTimeDMY(new Date())}</span>
        </div>
      </div>

      {/* Category View Details Modal */}
      {(() => {
        const viewReport = viewingCategory ? buildCategoryReportData(viewingCategory) : null;
        return (
          <Modal
            isOpen={Boolean(viewingCategory && viewReport)}
            onClose={() => setViewingCategory(null)}
            title={viewReport?.title || 'Report Details'}
            wide
          >
            {viewReport && (
              <div className="pl-view-modal">
                <div className="pl-view-summary-bar">
                  <div className="pl-view-summary-left">
                    <span className="pl-view-pill">{viewReport.countLabel}</span>
                    <span className={`pl-view-total ${viewReport.isExpense ? 'is-neg' : 'is-pos'}`}>
                      {viewReport.totalLabel}: {viewReport.totalAmountText}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="category-pdf-btn"
                    onClick={() => handleDownloadCategoryPDF(viewingCategory)}
                  >
                    <Download size={14} /> <span>Download PDF</span>
                  </button>
                </div>

                <div className="pl-view-table-wrap">
                  <table className="breakdown-table is-pro">
                    <thead>
                      <tr>
                        {viewReport.cols.map((col, idx) => (
                          <th
                            key={col}
                            style={idx === viewReport.cols.length - 1 ? { textAlign: 'right' } : undefined}
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {viewReport.dataRows.length === 0 ? (
                        <tr>
                          <td colSpan={viewReport.cols.length} style={{ textAlign: 'center', color: 'var(--text-dim)', padding: '28px 16px' }}>
                            {viewReport.emptyText}
                          </td>
                        </tr>
                      ) : (
                        viewReport.dataRows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {viewReport.cols.map((col, cIdx) => {
                              const isLast = cIdx === viewReport.cols.length - 1;
                              return (
                                <td
                                  key={col}
                                  className={isLast ? `amount-cell is-num ${viewReport.isExpense ? 'amount-neg' : 'amount-pos'}` : ''}
                                >
                                  {row[col] ?? '—'}
                                </td>
                              );
                            })}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="pl-view-footer">
                  <button type="button" className="pl-view-close-btn" onClick={() => setViewingCategory(null)}>
                    Close
                  </button>
                </div>
              </div>
            )}
          </Modal>
        );
      })()}
    </div>
  );
};

export default FinancialReport;
