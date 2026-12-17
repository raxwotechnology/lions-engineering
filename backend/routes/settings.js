const express = require('express');
const router = express.Router();
const Setting = require('../models/Setting');
const { authMiddleware, authorizeRoles } = require('../middleware/authMiddleware');

// Get settings (Public or Auth)
router.get('/', async (req, res) => {
  try {
    let settings = await Setting.findOne();
    if (!settings) {
      settings = await Setting.create({
        companyName: 'LIONS ENGINEERING & TOOL CENTER',
        phones: ['074 1620948'],
        toolRentPhones: ['074 1620948'],
        salesItemsPhones: ['078 9435319', '077 2138344'],
        address: 'No: 100/31/C/1, Weralupitiya, Avissawella.',
        toolRentAddress: 'No: 100/31/C/1, Weralupitiya, Avissawella.',
        salesItemsAddress: 'No:23B/3, House Scheme, Avissawella',
        email: 'lionsengineeringcompany@gmail.com',
        regNo: 'WP/COL/SE/2025/00172'
      });
    } else {
      if (!settings.toolRentAddress && settings.address) {
        settings.toolRentAddress = settings.address;
      }
      if (!settings.salesItemsAddress) {
        settings.salesItemsAddress = 'No:23B/3, House Scheme, Avissawella';
      }
      if ((!settings.toolRentPhones || settings.toolRentPhones.length === 0) && settings.phones?.length) {
        settings.toolRentPhones = settings.phones;
      }
      if (!settings.salesItemsPhones || settings.salesItemsPhones.length === 0) {
        settings.salesItemsPhones = ['078 9435319', '077 2138344'];
      }
    }
    res.json(settings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update settings (Admin only)
router.put('/', authMiddleware, authorizeRoles('Admin'), async (req, res) => {
  try {
    let settings = await Setting.findOne();
    if (!settings) {
      settings = new Setting(req.body);
    } else {
      Object.assign(settings, req.body);
    }
    const updated = await settings.save();
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;
