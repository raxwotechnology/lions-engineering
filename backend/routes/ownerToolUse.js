const express = require('express');
const router = express.Router();
const OwnerToolUse = require('../models/OwnerToolUse');
const Tool = require('../models/Tool');
const { authMiddleware, authorizeRoles } = require('../middleware/authMiddleware');

/**
 * Owner Personal Tool Use routes:
 * Adjusts Tool.stock only — intentionally creates NO Booking, Invoice, Payment, or Financial records.
 */

// GET all owner tool use records
router.get('/', authMiddleware, async (req, res) => {
  try {
    const records = await OwnerToolUse.find()
      .populate('tool', 'number model category stock status')
      .sort({ createdAt: -1 });
    res.json(records);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST record a tool taken by the owner for personal business work (stock-only decrement)
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { toolId, quantity, takenBy, purpose, takenDate, expectedReturnDate } = req.body;
    const qty = Number(quantity) || 1;

    if (!toolId) {
      return res.status(400).json({ message: 'Please select a tool.' });
    }
    if (qty < 1 || !Number.isFinite(qty)) {
      return res.status(400).json({ message: 'Quantity must be at least 1.' });
    }

    const tool = await Tool.findById(toolId);
    if (!tool) {
      return res.status(404).json({ message: 'Tool not found.' });
    }

    const currentStock = Number(tool.stock ?? 1);
    if (currentStock < qty) {
      return res.status(400).json({
        message: `Insufficient stock for ${tool.number}. Available: ${currentStock}, Requested: ${qty}.`
      });
    }

    const updatedTool = await Tool.findByIdAndUpdate(
      tool._id,
      { $inc: { stock: -qty } },
      { new: true }
    );
    if (updatedTool && updatedTool.stock <= 0) {
      await Tool.findByIdAndUpdate(tool._id, { status: 'Unavailable' });
    }

    const record = new OwnerToolUse({
      tool: tool._id,
      toolNumber: tool.number,
      toolModel: tool.model || '',
      toolCategory: tool.category || '',
      quantity: qty,
      returnedQuantity: 0,
      takenBy: (takenBy || 'Owner').trim(),
      purpose: (purpose || '').trim(),
      takenDate: takenDate ? new Date(takenDate) : new Date(),
      expectedReturnDate: expectedReturnDate ? new Date(expectedReturnDate) : undefined,
      status: 'Taken',
      createdByName: req.user?.name || ''
    });

    const saved = await record.save();
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// PUT return tool(s) back to stock (full or partial, stock-only increment)
router.put('/:id/return', authMiddleware, async (req, res) => {
  try {
    const record = await OwnerToolUse.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ message: 'Record not found.' });
    }

    const remaining = Math.max(0, (record.quantity || 1) - (record.returnedQuantity || 0));
    if (remaining <= 0) {
      return res.status(400).json({ message: 'All units for this entry are already returned.' });
    }

    const requestedReturn = req.body.returnQuantity !== undefined
      ? Number(req.body.returnQuantity)
      : remaining;

    if (!Number.isFinite(requestedReturn) || requestedReturn <= 0 || requestedReturn > remaining) {
      return res.status(400).json({
        message: `Return quantity must be between 1 and ${remaining}.`
      });
    }

    const updatedTool = await Tool.findByIdAndUpdate(
      record.tool,
      { $inc: { stock: requestedReturn } },
      { new: true }
    );
    if (updatedTool && updatedTool.stock > 0 && updatedTool.status === 'Unavailable') {
      await Tool.findByIdAndUpdate(record.tool, { status: 'Available' });
    }

    record.returnedQuantity = (record.returnedQuantity || 0) + requestedReturn;
    if (record.returnedQuantity >= record.quantity) {
      record.status = 'Returned';
      record.returnedDate = new Date();
    } else {
      record.status = 'Partially Returned';
    }

    const updated = await record.save();
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE record (restores any unreturned stock so inventory stays accurate)
router.delete('/:id', authMiddleware, authorizeRoles('Admin', 'Manager'), async (req, res) => {
  try {
    const record = await OwnerToolUse.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ message: 'Record not found.' });
    }

    const remaining = Math.max(0, (record.quantity || 1) - (record.returnedQuantity || 0));
    if (remaining > 0 && record.tool) {
      const updatedTool = await Tool.findByIdAndUpdate(
        record.tool,
        { $inc: { stock: remaining } },
        { new: true }
      );
      if (updatedTool && updatedTool.stock > 0 && updatedTool.status === 'Unavailable') {
        await Tool.findByIdAndUpdate(record.tool, { status: 'Available' });
      }
    }

    await OwnerToolUse.findByIdAndDelete(req.params.id);
    res.json({ message: 'Owner tool use record deleted and unreturned stock restored.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
