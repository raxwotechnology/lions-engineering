const mongoose = require('mongoose');

const settingSchema = new mongoose.Schema({
  companyName: { type: String, default: 'LIONS ENGINEERING & TOOL CENTER' },
  address: { type: String, default: 'No: 100/31/C/1, Weralupitiya, Avissawella.' },
  toolRentAddress: { type: String, default: 'No: 100/31/C/1, Weralupitiya, Avissawella.' },
  salesItemsAddress: { type: String, default: 'No:23B/3, House Scheme, Avissawella' },
  phones: [{ type: String }],
  toolRentPhones: { type: [String], default: ['074 1620948'] },
  salesItemsPhones: { type: [String], default: ['078 9435319', '077 2138344'] },
  email: { type: String, default: 'lionsengineeringcompany@gmail.com' },
  regNo: { type: String, default: 'WP/COL/SE/2025/00172' },
  logo: { type: String }, // Base64 or URL
  adminName: { type: String, default: 'Master Admin' },
  adminAvatar: { type: String, default: '' },
  currency: { type: String, default: 'LKR' },
  invoicePaperFormat: {
    type: String,
    enum: ['dotmatrix_half', 'print_half_download_a4', 'a4'],
    default: 'dotmatrix_half'
  },
  // Full bill SMS sent on booking confirm — editable in Settings
  smsBookingTemplate: { type: String, default: '' },
  smsFollowupTemplate: {
    type: String,
    default: 'Dear {clientName}, This is a reminder from {companyName}. Your rental of {toolNo} was due on {returnDate}. Outstanding balance: LKR {balanceAmount}. Please arrange return/payment at your earliest convenience.'
  },
  smsReturnTemplate: {
    type: String,
    default: ''
  },
  smsAdvanceTemplate: { type: String, default: '' },
  overdueSmsMaxDays: { type: Number, default: 4 },
  followupDays: { type: Number, default: 14 }, // Days after booking to send follow-up
  privacyPolicy: { type: String, default: 'We value your privacy. Your personal information is securely stored and only used for rental purposes.' },
  termsConditions: { type: String, default: '1. Tools must be returned in the same condition.\n2. Late returns will incur extra charges.\n3. The renter is responsible for any damage or loss.' },
  
  // Overdue Charge Settings
  enableOverdueCharges: { type: Boolean, default: true },
  defaultOverdueChargePerDay: { type: Number, default: 500 },
  smsOverdueReminderTemplate: {
    type: String,
    default: 'Dear {clientName}, This is a reminder from {companyName}. Your rental of {itemName} is overdue by {overdueDays} days. Added rent: LKR {dailyRate} per day. Total overdue: LKR {overdueCharge}. Please return the item immediately.'
  }
}, { timestamps: true });

module.exports = mongoose.model('Setting', settingSchema);
