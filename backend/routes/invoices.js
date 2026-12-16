const express = require('express');
const router = express.Router();
const Invoice = require('../models/Invoice');
const Booking = require('../models/Booking');
const Client = require('../models/Client');
const Counter = require('../models/Counter');
const Accessory = require('../models/Accessory');
const Payment = require('../models/Payment');
const Account = require('../models/Account');
const Setting = require('../models/Setting');
const { sendSMS } = require('../utils/smsService');
const { buildAdvancePaymentSms } = require('../utils/smsTemplate');
const { authMiddleware } = require('../middleware/authMiddleware');

async function getNextSequence(name) {
  const counter = await Counter.findOneAndUpdate(
    { id: name },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return counter.seq;
}

// Helper to sync invoice to payment book (avoid duplicate payments when linked to a booking)
async function syncToPaymentBook(invoice, { paymentReceivedNow = false } = {}) {
    const existing = await Payment.findOne({
        $or: [
            ...(invoice.bookingId ? [{ bookingId: invoice.bookingId }] : []),
            { invoiceId: invoice._id }
        ]
    });

    const paymentData = {
        date: paymentReceivedNow ? new Date() : (existing?.date || invoice.date || new Date()),
        client: invoice.clientName,
        tool: invoice.items?.[0]?.toolNumber || invoice.toolNo || 'Various',
        city: invoice.site || '',
        hireAmount: invoice.totalAmount,
        takenAmount: invoice.advancePayment || 0,
        paidAmount: invoice.advancePayment || 0,
        balance: Math.max(0, (invoice.totalAmount || 0) - (invoice.advancePayment || 0)),
        status: invoice.status === 'Paid' ? 'Paid' : ((invoice.advancePayment || 0) > 0 ? 'Partial' : 'Pending'),
        paymentMethod: invoice.paymentMethod || existing?.paymentMethod || 'Cash',
        accountId: invoice.accountId || existing?.accountId,
        ...(invoice.bookingId ? { bookingId: invoice.bookingId } : {}),
        invoiceId: invoice._id,
        invoiceNo: invoice.invoiceNo,
        createdBy: existing?.createdBy || invoice.createdBy || invoice.updatedBy,
        createdByName: existing?.createdByName || invoice.createdByName || invoice.updatedByName || '',
        updatedBy: invoice.updatedBy || existing?.updatedBy,
        updatedByName: invoice.updatedByName || existing?.updatedByName || ''
    };

    if (existing) {
        await Payment.findByIdAndUpdate(existing._id, paymentData, { new: true });
    } else {
        await Payment.create(paymentData);
    }
}

async function syncBookingInvoiceFromInvoice(invoice) {
  if (!invoice.bookingId) return;
  const payload = {
    invoiceId: invoice._id,
    invoiceNo: invoice.invoiceNo,
    advancePayment: invoice.advancePayment || 0,
    balanceAmount: invoice.balanceAmount ?? Math.max(0, (invoice.totalAmount || 0) - (invoice.advancePayment || 0))
  };

  if (invoice.status === 'Paid') {
    payload.balanceAmount = 0;
    payload.status = 'Completed';
  }

  await Booking.findByIdAndUpdate(invoice.bookingId, payload, { new: false });
}

// Get all invoices
router.get('/', authMiddleware, async (req, res) => {
  try {
    const invoices = await Invoice.find().sort({ createdAt: -1 }).lean();

    const bookingIds = invoices.map((inv) => inv.bookingId).filter(Boolean);
    const bookings = bookingIds.length
      ? await Booking.find({ _id: { $in: bookingIds } })
          .select('clientNic clientPhone customerIdFront customerIdBack items accessories soldItems advancePayment balanceAmount totalAmount')
          .lean()
      : [];
    const bookingMap = new Map(bookings.map((b) => [String(b._id), b]));

    const clients = await Client.find()
      .select('name nic contact customerIdFront customerIdBack')
      .lean();
    const clientMap = new Map(
      clients
        .filter((c) => c.name)
        .map((c) => [c.name.trim().toLowerCase(), c])
    );

    const enriched = invoices.map((inv) => {
      const booking = inv.bookingId ? bookingMap.get(String(inv.bookingId)) : null;
      const client = inv.clientName
        ? clientMap.get(inv.clientName.trim().toLowerCase())
        : null;

      const mergePaymentFields = (invArr = [], bkArr = [], keyFn) =>
        invArr.map((entry, idx) => {
          const bkMatch = bkArr[idx] || bkArr.find((b) => keyFn(b) === keyFn(entry));
          const amountPaid = entry.amountPaid !== undefined && entry.amountPaid !== 0
            ? Number(entry.amountPaid)
            : Number(bkMatch?.amountPaid || 0);
          const amountDue = entry.amountDue !== undefined && entry.amountDue !== 0
            ? Number(entry.amountDue)
            : Number(bkMatch?.amountDue ?? 0);
          return {
            ...entry,
            amountPaid,
            amountDue,
            returnStatus: entry.returnStatus || bkMatch?.returnStatus || ''
          };
        });

      return {
        ...inv,
        clientNic: inv.clientNic || booking?.clientNic || client?.nic || '',
        clientPhone: inv.clientPhone || booking?.clientPhone || client?.contact || '',
        customerIdFront: inv.customerIdFront || booking?.customerIdFront || client?.customerIdFront || '',
        customerIdBack: inv.customerIdBack || booking?.customerIdBack || client?.customerIdBack || '',
        items: booking
          ? mergePaymentFields(inv.items, booking.items, (x) => x.toolNumber || '')
          : inv.items,
        accessories: booking
          ? mergePaymentFields(inv.accessories, booking.accessories, (x) => x.name || '')
          : inv.accessories,
        soldItems: booking
          ? mergePaymentFields(inv.soldItems, booking.soldItems, (x) => `${x.toolNumber || ''}-${x.model || ''}`)
          : inv.soldItems
      };
    });

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Create invoice
router.post('/', async (req, res) => {
  try {
    // Auto-generate invoice number if not provided
    if (!req.body.invoiceNo || req.body.invoiceNo === '') {
      const seq = await getNextSequence('invoiceNo');
      const year = new Date().getFullYear().toString().slice(-2);
      req.body.invoiceNo = `RT-INV-${year}-${seq.toString().padStart(4, '0')}`;
    }

    if (req.body.accountId === '') req.body.accountId = null;
    const newInvoice = new Invoice({
      ...req.body,
      createdBy: req.user.id,
      createdByName: req.user.name,
      updatedBy: req.user.id,
      updatedByName: req.user.name
    });
    const saved = await newInvoice.save();

    // Sync to Payment Book
    await syncToPaymentBook(saved);
    await syncBookingInvoiceFromInvoice(saved);

    // Deduct stock for accessories
    if (req.body.accessories && Array.isArray(req.body.accessories)) {
        for (const item of req.body.accessories) {
            await Accessory.findOneAndUpdate(
                { name: item.name },
                { $inc: { stock: -item.quantity } }
            );
        }
    }

    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.put('/:id', authMiddleware, async (req, res) => {
  try {
    const updateData = {
      ...req.body,
      updatedBy: req.user.id,
      updatedByName: req.user.name
    };
    if (updateData.accountId === '') updateData.accountId = null;
    const updated = await Invoice.findByIdAndUpdate(req.params.id, updateData, { new: true });
    if (updated) {
      await syncToPaymentBook(updated);
      await syncBookingInvoiceFromInvoice(updated);
    }
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Mark invoice as Paid or Add Payment
router.post('/:id/pay', authMiddleware, async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return res.status(404).json({ message: 'Invoice not found' });

    const { paymentAmount, paymentMethod, accountId } = req.body;
    
    let amountAdded = 0;
    if (paymentAmount !== undefined) {
      amountAdded = Number(paymentAmount);
      invoice.advancePayment = (invoice.advancePayment || 0) + amountAdded;
    } else {
      amountAdded = invoice.totalAmount - (invoice.advancePayment || 0);
      invoice.advancePayment = invoice.totalAmount;
    }

    if (paymentMethod) invoice.paymentMethod = paymentMethod;
    if (accountId) invoice.accountId = accountId;

    const remaining = invoice.totalAmount - invoice.advancePayment;
    invoice.balanceAmount = remaining > 0 ? remaining : 0;
    if (invoice.balanceAmount <= 0) invoice.status = 'Paid';
    
    invoice.updatedBy = req.user.id;
    invoice.updatedByName = req.user.name;

    const saved = await invoice.save();
    await syncToPaymentBook(saved, { paymentReceivedNow: amountAdded > 0 });
    await syncBookingInvoiceFromInvoice(saved);

    // Update bank balance if Bank Transfer
    if (saved.paymentMethod === 'Bank Transfer' && saved.accountId && amountAdded > 0) {
        await Account.findByIdAndUpdate(saved.accountId, { $inc: { balance: amountAdded } });
    }

    // Send advance payment SMS when linked to a booking
    if (amountAdded > 0 && saved.bookingId) {
      try {
        const booking = await Booking.findById(saved.bookingId).lean();
        if (booking?.clientPhone) {
          const settings = await Setting.findOne();
          const smsData = {
            ...booking,
            invoiceNo: saved.invoiceNo || booking.invoiceNo,
            totalAmount: saved.totalAmount ?? booking.totalAmount,
            advancePayment: saved.advancePayment,
            balanceAmount: saved.balanceAmount
          };
          const msg = buildAdvancePaymentSms(smsData, settings, {
            amountReceived: amountAdded,
            paymentMethod: paymentMethod || saved.paymentMethod || 'Cash'
          });
          if (msg) await sendSMS(booking.clientPhone, msg);
        }
      } catch (smsErr) {
        console.error('Invoice payment SMS failed:', smsErr.message);
      }
    }

    res.json(saved);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Delete invoice
router.delete('/:id', authMiddleware, async (req, res) => {
    try {
      await Invoice.findByIdAndDelete(req.params.id);
      await Payment.findOneAndDelete({ invoiceId: req.params.id });
      res.json({ message: 'Invoice and linked payment deleted' });
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
});

module.exports = router;
