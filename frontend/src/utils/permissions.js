export const DEFAULT_STAFF_PERMISSIONS = [
  'dashboard',
  'bookings',
  'inventory',
  'compliance'
];

export const PERMISSION_GROUPS = [
  {
    title: 'Operations',
    items: [
      { key: 'dashboard', label: 'Main Dashboard' },
      { key: 'bookings', label: 'Rentals & Bookings' },
      { key: 'invoices', label: 'Invoices & Payments' },
      { key: 'quotations', label: 'Price Quotes' }
    ]
  },
  {
    title: 'Inventory',
    items: [
      { key: 'inventory', label: 'Combined Inventory' },
      { key: 'compliance', label: 'Service & Maint.' },
      { key: 'ownerUse', label: 'Owner Tool Use' }
    ]
  },
  {
    title: 'Finance',
    items: [
      { key: 'accounts', label: 'Bank Accounts' },
      { key: 'cheques', label: 'Cheque Ledger' },
      { key: 'expenses', label: 'Other Expenses' },
      { key: 'extraIncome', label: 'Extra Income' },
      { key: 'reports', label: 'Financial Reports' }
    ]
  },
  {
    title: 'Staff & CRM',
    items: [
      { key: 'employees', label: 'Our Team' },
      { key: 'attendance', label: 'Staff Attendance' },
      { key: 'attendanceReport', label: 'Attendance Report' },
      { key: 'salaries', label: 'Staff Salaries' },
      { key: 'clients', label: 'Customer List' }
    ]
  },
  {
    title: 'System',
    items: [
      { key: 'audit', label: 'Audit Trail' },
      { key: 'settings', label: 'Settings' }
    ]
  }
];

export const ALL_PERMISSION_KEYS = PERMISSION_GROUPS.flatMap((g) => g.items.map((it) => it.key));

const PERMISSION_LABEL_MAP = Object.fromEntries(
  PERMISSION_GROUPS.flatMap((g) => g.items.map((it) => [it.key, it.label]))
);

export const isAdminOrManagerRole = (role) =>
  ['admin', 'manager'].includes(String(role || '').trim().toLowerCase());

export const parseStoredPermissions = (raw) => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

export const hasTabPermission = (role, permissions, tabId) => {
  if (isAdminOrManagerRole(role)) return true;
  if (Array.isArray(permissions) && permissions.includes('*')) return true;

  const list = Array.isArray(permissions) ? permissions : DEFAULT_STAFF_PERMISSIONS;
  if (tabId === 'tool-reg') {
    return list.includes('inventory') || list.includes('tool-reg');
  }
  if (tabId === 'payments') {
    return list.includes('invoices') || list.includes('payments');
  }
  return list.includes(tabId);
};

export const getFirstAllowedTab = (role, permissions) => {
  if (isAdminOrManagerRole(role)) return 'dashboard';
  const list = Array.isArray(permissions) ? permissions : DEFAULT_STAFF_PERMISSIONS;
  if (list.includes('dashboard')) return 'dashboard';
  return ALL_PERMISSION_KEYS.find((k) => list.includes(k)) || 'dashboard';
};

export const formatPermissionsSummary = (permissions, role) => {
  if (isAdminOrManagerRole(role) || (Array.isArray(permissions) && permissions.includes('*'))) {
    return 'Full Access (All Functions)';
  }
  const list = Array.isArray(permissions) ? permissions : DEFAULT_STAFF_PERMISSIONS;
  if (list.length === 0) return 'No Website Access';
  return list.map((k) => PERMISSION_LABEL_MAP[k] || k).join(', ');
};
