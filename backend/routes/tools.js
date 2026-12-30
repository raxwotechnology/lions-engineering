const express = require('express');
const router = express.Router();
const Tool = require('../models/Tool');
const Counter = require('../models/Counter');
const Accessory = require('../models/Accessory');
const Expense = require('../models/Expense');
const { authMiddleware, authorizeRoles } = require('../middleware/authMiddleware');

async function peekNextToolNumber() {
  const counter = await Counter.findOne({ id: 'toolNumber' }).lean();
  let seq = (counter?.seq || 0) + 1;
  for (let attempt = 0; attempt < 100; attempt++) {
    const number = `TL-${String(seq).padStart(4, '0')}`;
    const [toolExists, accExists] = await Promise.all([
      Tool.findOne({ number }).select('_id').lean(),
      Accessory.findOne({ number }).select('_id').lean()
    ]);
    if (!toolExists && !accExists) return number;
    seq += 1;
  }
  throw new Error('Could not generate a unique tool ID. Please try again.');
}

async function generateToolNumber() {
  for (let attempt = 0; attempt < 100; attempt++) {
    const counter = await Counter.findOneAndUpdate(
      { id: 'toolNumber' },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    const number = `TL-${String(counter.seq).padStart(4, '0')}`;
    const [toolExists, accExists] = await Promise.all([
      Tool.findOne({ number }).select('_id').lean(),
      Accessory.findOne({ number }).select('_id').lean()
    ]);
    if (!toolExists && !accExists) return number;
  }
  throw new Error('Could not generate a unique tool ID. Please try again.');
}

// Renewal logic for maintenance/warranty
router.patch('/:id/renew', authMiddleware, authorizeRoles('Admin', 'Manager'), async (req, res) => {
  try {
    const { type, newExpirationDate, cost } = req.body;
    const tool = await Tool.findById(req.params.id);
    if (!tool) return res.status(404).json({ message: 'Tool not found' });

    // Update the relevant date based on type
    if (type === 'warranty') {
      tool.warrantyExpirationDate = newExpirationDate;
    } else if (type === 'service') {
      tool.nextServiceDate = newExpirationDate;
      tool.lastServiceDate = new Date();
    } else {
      return res.status(400).json({ message: 'Invalid renewal type' });
    }

    await tool.save();

    // Create an expense record if cost is provided
    if (cost > 0) {
      const expense = new Expense({
        date: new Date(),
        description: `${type.charAt(0).toUpperCase() + type.slice(1)} Renewal/Service - ${tool.number}`,
        amount: cost,
        category: 'Maintenance',
        toolId: tool._id,
        toolNumber: tool.number,
        note: `Auto-generated from renewal of ${type}`
      });
      await expense.save();
    }

    res.json({ message: 'Renewal successful', tool });
  } catch (err) {
    console.error('Renewal error:', err);
    res.status(400).json({ message: err.message });
  }
});

// Get all tools with dynamic availability check & active holders
router.get('/', authMiddleware, async (req, res) => {
  try {
    const Booking = require('../models/Booking');
    const OwnerToolUse = require('../models/OwnerToolUse');

    const [tools, activeBookings, activeOwnerUses] = await Promise.all([
      Tool.find().sort({ number: 1 }),
      Booking.find({
        status: { $in: ['Confirmed', 'Active'] }
      })
        .select('bookingId invoiceNo clientName clientPhone pickupDate returnDate status tool items')
        .lean(),
      OwnerToolUse.find({
        status: { $in: ['Taken', 'Partially Returned'] }
      })
        .select('tool quantity returnedQuantity takenBy purpose takenDate expectedReturnDate status')
        .lean()
    ]);

    const now = new Date();

    const updatedTools = tools.map((t) => {
      const toolIdStr = String(t._id);
      const toolObj = t.toObject();
      const activeHolders = [];
      let currentActiveBooking = null;

      for (const b of activeBookings) {
        const bItems = Array.isArray(b.items) ? b.items : [];
        const matchedItems = bItems.filter(
          (it) =>
            String(it.tool) === toolIdStr &&
            (Number(it.returnedQuantity) || 0) < (Number(it.quantity) || 1) &&
            it.returnStatus !== 'Returned'
        );

        if (matchedItems.length > 0) {
          const outQty = matchedItems.reduce(
            (sum, it) => sum + Math.max(0, (Number(it.quantity) || 1) - (Number(it.returnedQuantity) || 0)),
            0
          );
          if (!currentActiveBooking && new Date(b.pickupDate) <= now) {
            currentActiveBooking = b;
          }
          activeHolders.push({
            type: 'Customer',
            name: b.clientName || 'Customer',
            phone: b.clientPhone || '',
            qty: outQty,
            invoiceNo: b.invoiceNo || b.bookingId || '',
            pickupDate: b.pickupDate,
            returnDate: matchedItems[0].expectedReturnDate || b.returnDate,
            status: b.status
          });
        } else if (bItems.length === 0 && String(b.tool) === toolIdStr) {
          if (!currentActiveBooking && new Date(b.pickupDate) <= now) {
            currentActiveBooking = b;
          }
          activeHolders.push({
            type: 'Customer',
            name: b.clientName || 'Customer',
            phone: b.clientPhone || '',
            qty: 1,
            invoiceNo: b.invoiceNo || b.bookingId || '',
            pickupDate: b.pickupDate,
            returnDate: b.returnDate,
            status: b.status
          });
        }
      }

      for (const o of activeOwnerUses) {
        if (String(o.tool) !== toolIdStr) continue;
        const remaining = Math.max(0, (Number(o.quantity) || 1) - (Number(o.returnedQuantity) || 0));
        if (remaining > 0) {
          activeHolders.push({
            type: 'Owner',
            name: o.takenBy || 'Owner',
            purpose: o.purpose || 'Personal business work',
            qty: remaining,
            takenDate: o.takenDate,
            returnDate: o.expectedReturnDate,
            status: o.status
          });
        }
      }

      toolObj.activeHolders = activeHolders;
      if (currentActiveBooking) {
        toolObj.currentBooking = currentActiveBooking;
        if ((toolObj.stock ?? 0) <= 0) {
          toolObj.status = 'Booked';
        }
      }
      if ((toolObj.stock ?? 0) > 0 && toolObj.status === 'Booked') {
        toolObj.status = 'Available';
      }

      return toolObj;
    });

    res.json(updatedTools);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Next auto-generated tool ID (for create form)
router.get('/next-id', authMiddleware, async (req, res) => {
  try {
    const number = await peekNextToolNumber();
    res.json({ number });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Add new tool — ID must not clash with any Accessory ID
router.post('/', authMiddleware, async (req, res) => {
  try {
    const rawNumber = (req.body.number || '').trim();
    if (!rawNumber) {
      return res.status(400).json({ message: 'Tool ID / Serial is required.' });
    }
    const normNum = rawNumber.toUpperCase();

    const accExists = await Accessory.findOne({ number: normNum });
    if (accExists) {
      return res.status(400).json({ message: `ID "${normNum}" is already used by an Accessory. Tool and Accessory IDs must be unique across both collections.` });
    }

    // Within-collection check
    const toolExists = await Tool.findOne({ number: normNum });
    if (toolExists) {
      return res.status(400).json({ message: `Tool ID "${normNum}" already exists. Please use a unique ID.` });
    }

    const tool = new Tool({ ...req.body, number: normNum });
    const newTool = await tool.save();
    res.status(201).json(newTool);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Update tool
router.put('/:id', authMiddleware, authorizeRoles('Admin', 'Manager'), async (req, res) => {
  try {
    const updatePayload = { ...req.body };
    if (typeof updatePayload.number === 'string') {
      const normNum = updatePayload.number.trim().toUpperCase();
      if (!normNum) {
        return res.status(400).json({ message: 'Tool ID cannot be empty.' });
      }
      const [accExists, toolExists] = await Promise.all([
        Accessory.findOne({ number: normNum }).select('_id').lean(),
        Tool.findOne({ number: normNum, _id: { $ne: req.params.id } }).select('_id').lean()
      ]);
      if (accExists) {
        return res.status(400).json({ message: `ID "${normNum}" is already used by an Accessory. Tool and Accessory IDs must be unique across both collections.` });
      }
      if (toolExists) {
        return res.status(400).json({ message: `Tool ID "${normNum}" already exists. Please use a unique ID.` });
      }
      updatePayload.number = normNum;
    }

    const updatedTool = await Tool.findByIdAndUpdate(
      req.params.id,
      updatePayload,
      { new: true }
    );
    res.json(updatedTool);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Delete tool
router.delete('/:id', authMiddleware, authorizeRoles('Admin', 'Manager'), async (req, res) => {
  try {
    await Tool.findByIdAndDelete(req.params.id);
    res.json({ message: 'Tool deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Mark / unmark a monthly lease payment
router.patch('/:id/lease-payment', authMiddleware, authorizeRoles('Admin', 'Manager'), async (req, res) => {
  try {
    const year  = Number(req.body.year);
    const month = Number(req.body.month);
    const paid  = Boolean(req.body.paid);

    const tool = await Tool.findById(req.params.id);
    if (!tool) return res.status(404).json({ message: 'Tool not found' });

    // Safely initialise the array if missing on older documents
    if (!Array.isArray(tool.leasePayments)) {
      tool.leasePayments = [];
    }

    // Find existing entry for this month/year (use Number coercion to be safe)
    const idx = tool.leasePayments.findIndex(
      lp => Number(lp.year) === year && Number(lp.month) === month
    );

    if (idx >= 0) {
      tool.leasePayments[idx].paid     = paid;
      tool.leasePayments[idx].paidDate = paid ? new Date() : null;
    } else {
      tool.leasePayments.push({ year, month, paid, paidDate: paid ? new Date() : null });
    }

    tool.markModified('leasePayments'); // ensure Mongoose detects nested array change
    await tool.save();
    res.json(tool);
  } catch (err) {
    console.error('Lease payment update error:', err);
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;
