const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const Employee = require('../models/Employee');
const Setting = require('../models/Setting');
const bcrypt = require('bcryptjs');
const { authMiddleware } = require('../middleware/authMiddleware');

const DEFAULT_STAFF_PERMISSIONS = ['dashboard', 'bookings', 'inventory', 'compliance'];

const getEffectivePermissions = (user) => {
  const role = String(user?.role || '').toLowerCase();
  if (role === 'admin' || role === 'manager') {
    return ['*'];
  }
  return Array.isArray(user?.permissions) ? user.permissions : DEFAULT_STAFF_PERMISSIONS;
};

// Register route
router.post('/register', async (req, res) => {
  try {
    const { username, password, name, role } = req.body;
    
    // Check if user exists
    const existing = await Employee.findOne({ username });
    if (existing) return res.status(400).json({ message: 'Username already taken' });

    const newUser = new Employee({
      username,
      password,
      name,
      role: role || 'Employee', // Default to employee
      status: 'Active'
    });

    await newUser.save();
    res.status(201).json({ success: true, message: 'User registered successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Login route
router.post('/login', async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');

  try {
    // 1. Check for Hardcoded Admin (Emergency/Initial Setup)
    if (username.toLowerCase() === 'admin' && password === 'admin@123') {
      const settings = await Setting.findOne().select('adminName adminAvatar').lean();
      const adminName = (settings?.adminName || '').trim() || 'Master Admin';
      const adminAvatar = settings?.adminAvatar || '';
      const token = jwt.sign(
        { id: '000000000000000000000001', username: 'admin', role: 'Admin', name: adminName, permissions: ['*'] },
        process.env.JWT_SECRET || 'supersecretkey123',
        { expiresIn: '1d' }
      );
      return res.json({ 
        success: true, 
        token, 
        user: { username: 'admin', role: 'Admin', name: adminName, avatar: adminAvatar, permissions: ['*'] } 
      });
    }

    // 2. Check Database for Employee/Manager/Admin (case-insensitive username)
    const user = await Employee.findOne({
      username: new RegExp(`^${username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
    });
    if (!user) {
      return res.status(401).json({ message: 'Invalid username or password' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid username or password' });
    }

    const permissions = getEffectivePermissions(user);

    const token = jwt.sign(
      { id: user._id, username: user.username, role: user.role, name: user.name, permissions },
      process.env.JWT_SECRET || 'supersecretkey123',
      { expiresIn: '1d' }
    );

    res.json({
      success: true,
      token,
      user: {
        username: user.username,
        role: user.role,
        name: user.name,
        avatar: user.avatar || '',
        permissions
      }
    });

  } catch (err) {
    console.error('Login Failure:', err);
    const errText = String(err?.message || '').toLowerCase();
    const dbUnavailable =
      errText.includes('buffering timed out') ||
      errText.includes('econnrefused') ||
      errText.includes('querysrv');

    res.status(500).json({ 
      message: dbUnavailable
        ? 'Database connection is currently unavailable. Try emergency login: admin / admin@123'
        : 'Server error during login',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined 
    });
  }
});

// Current user profile & permissions
router.get('/me', authMiddleware, async (req, res) => {
  try {
    if (req.user.id === '000000000000000000000001') {
      const settings = await Setting.findOne().select('adminName adminAvatar').lean();
      return res.json({
        username: 'admin',
        role: 'Admin',
        name: (settings?.adminName || '').trim() || 'Master Admin',
        avatar: settings?.adminAvatar || '',
        permissions: ['*']
      });
    }
    const user = await Employee.findById(req.user.id).select('username role name avatar permissions');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    return res.json({
      username: user.username,
      role: user.role,
      name: user.name,
      avatar: user.avatar || '',
      permissions: getEffectivePermissions(user)
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Update current user profile (name, avatar) and optionally company branding for Admin
router.put('/profile', authMiddleware, async (req, res) => {
  try {
    const { name, avatar, companyName, logo, phones, address, email, regNo } = req.body;
    const isMasterAdmin = req.user.id === '000000000000000000000001';
    const isAdmin = String(req.user.role || '').toLowerCase() === 'admin';

    let settings = null;
    if (isMasterAdmin || isAdmin) {
      settings = await Setting.findOne();
      if (!settings) {
        settings = new Setting({ companyName: 'LIONS ENGINEERING & TOOL CENTER' });
      }
      if (isMasterAdmin) {
        if (name !== undefined && String(name).trim()) {
          settings.adminName = String(name).trim();
        }
        if (avatar !== undefined) {
          settings.adminAvatar = avatar || '';
        }
      }
      if (isAdmin) {
        if (companyName !== undefined && String(companyName).trim()) {
          settings.companyName = String(companyName).trim();
        }
        if (logo !== undefined) {
          settings.logo = logo || '';
        }
        if (phones !== undefined) {
          const parsedPhones = Array.isArray(phones)
            ? phones.map((p) => String(p).trim()).filter(Boolean)
            : String(phones)
                .split(/[,/\n]+/)
                .map((p) => p.trim())
                .filter(Boolean);
          settings.phones = parsedPhones;
        }
        if (address !== undefined) {
          settings.address = String(address).trim();
        }
        if (email !== undefined) {
          settings.email = String(email).trim();
        }
        if (regNo !== undefined) {
          settings.regNo = String(regNo).trim();
        }
      }
      await settings.save();
    }

    if (isMasterAdmin) {
      return res.json({
        username: 'admin',
        role: 'Admin',
        name: settings?.adminName || 'Master Admin',
        avatar: settings?.adminAvatar || '',
        permissions: ['*'],
        settings
      });
    }

    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    if (name !== undefined && String(name).trim()) {
      user.name = String(name).trim();
    }
    if (avatar !== undefined) {
      user.avatar = avatar || '';
    }
    await user.save();

    return res.json({
      username: user.username,
      role: user.role,
      name: user.name,
      avatar: user.avatar || '',
      permissions: getEffectivePermissions(user),
      settings
    });
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
});

module.exports = router;
