const mongoose = require('mongoose');

const OwnerToolUseSchema = new mongoose.Schema({
  tool: { type: mongoose.Schema.Types.ObjectId, ref: 'Tool', required: true },
  toolNumber: { type: String, required: true },
  toolModel: { type: String, default: '' },
  toolCategory: { type: String, default: '' },
  quantity: { type: Number, required: true, min: 1, default: 1 },
  returnedQuantity: { type: Number, default: 0, min: 0 },
  takenBy: { type: String, default: 'Owner' },
  purpose: { type: String, default: '' },
  takenDate: { type: Date, default: Date.now },
  expectedReturnDate: { type: Date },
  returnedDate: { type: Date },
  status: {
    type: String,
    enum: ['Taken', 'Partially Returned', 'Returned'],
    default: 'Taken'
  },
  createdByName: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('OwnerToolUse', OwnerToolUseSchema);
