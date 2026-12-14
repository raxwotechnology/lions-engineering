import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Menu, X, Sun, Moon, Bell, AlertTriangle, Phone, ArrowRight } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import BookingBook from './components/BookingBook';
import InventoryDashboard from './components/InventoryDashboard';
import SalaryBook from './components/SalaryBook';
import PaymentBook from './components/PaymentBook';
import Clients from './components/Clients';
import Employees from './components/Employees';
import FinancialReport from './components/FinancialReport';
import InvoiceBook from './components/InvoiceBook';
import QuotationBook from './components/QuotationBook';
import AttendanceBook from './components/AttendanceBook';
import ExtraIncome from './components/ExtraIncome';
import Expenses from './components/Expenses';
import Accounts from './components/Accounts';
import Cheques from './components/Cheques';
import api, { settingsAPI, bookingAPI } from './services/api';
import Modal from './components/Modal';
import { getOverdueBookings } from './utils/overdueAlerts';
import {
  parseStoredPermissions,
  hasTabPermission,
  getFirstAllowedTab
} from './utils/permissions';
import ComplianceBook from './components/ComplianceBook';
import Login from './components/Login';
import AuditLog from './components/AuditLog';
import RoleSelection from './components/RoleSelection';
import ToolRegistration from './components/ToolRegistration';
import OwnerToolUse from './components/OwnerToolUse';
import Settings from './components/Settings';
import AdminProfileModal from './components/AdminProfileModal';
import { alertDialog } from './utils/feedback';
import './App.css';
import './styles/Modal.css';

const PAGE_TITLES = {
  dashboard: 'Main Overview',
  bookings: 'Rentals & Bookings',
  salaries: 'Staff Wages & Payroll',
  payments: 'Payment History',
  clients: 'Our Customers',
  inventory: 'Combined Inventory',
  compliance: 'Maintenance & Service',
  employees: 'Team Members',
  reports: 'Profit & Loss Report',
  invoices: 'Customer Invoices',
  quotations: 'Service Quotes',
  attendance: 'Staff Attendance',
  attendanceReport: 'Staff Attendance Report',
  extraIncome: 'Operational Income',
  expenses: 'Business Expenses',
  accounts: 'Accounts Management',
  cheques: 'Cheques Management',
  'tool-reg': 'Tool Registration',
  ownerUse: 'Owner Personal Tool Use',
  hires: 'Daily Rental Log',
  settings: 'System Configuration',
  audit: 'System Audit Trail',
};

const App = () => {
  // Main application state
  const [isAuthenticated, setIsAuthenticated] = useState(!!localStorage.getItem('raxwo_auth_token'));
  const [selectedRole, setSelectedRole] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(localStorage.getItem('raxwo_sidebar_collapsed') === 'true');
  const [theme, setTheme] = useState(localStorage.getItem('raxwo_theme') || 'light');
  const [appSettings, setAppSettings] = useState(null);

  const userRole = localStorage.getItem('raxwo_user_role');
  const [userName, setUserName] = useState(() => localStorage.getItem('raxwo_user_name'));
  const [userAvatar, setUserAvatar] = useState(() => localStorage.getItem('raxwo_user_avatar') || '');
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [userPermissions, setUserPermissions] = useState(() =>
    parseStoredPermissions(localStorage.getItem('raxwo_user_permissions'))
  );
  const [allBookings, setAllBookings] = useState([]);
  const [overdueModalOpen, setOverdueModalOpen] = useState(false);
  const [overdueBannerDismissed, setOverdueBannerDismissed] = useState(false);
  const [invoiceNavContext, setInvoiceNavContext] = useState(null);

  const openInvoicesPage = useCallback((ctx = {}) => {
    setInvoiceNavContext({
      tab: ctx.tab || 'Invoices',
      search: ctx.search || '',
      key: Date.now()
    });
    setActiveTab('invoices');
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('raxwo_theme', theme);
  }, [theme]);

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const res = await settingsAPI.get();
      setAppSettings(res.data);
    } catch (err) {
      console.error('Failed to fetch settings');
    }
  };

  const toggleTheme = () => {
    setTheme(prev => prev === 'light' ? 'dark' : 'light');
  };

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('raxwo_sidebar_collapsed', String(next));
      return next;
    });
  };

  // Sync latest role, profile & permissions from server when authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    api.get('auth/me')
      .then((res) => {
        if (res.data) {
          if (res.data.role) localStorage.setItem('raxwo_user_role', res.data.role);
          if (res.data.name) {
            localStorage.setItem('raxwo_user_name', res.data.name);
            setUserName(res.data.name);
          }
          if (res.data.avatar !== undefined) {
            localStorage.setItem('raxwo_user_avatar', res.data.avatar || '');
            setUserAvatar(res.data.avatar || '');
          }
          if (Array.isArray(res.data.permissions)) {
            localStorage.setItem('raxwo_user_permissions', JSON.stringify(res.data.permissions));
            setUserPermissions(res.data.permissions);
          }
        }
      })
      .catch(() => {});
  }, [isAuthenticated]);

  const fetchOverdueCheck = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await bookingAPI.get();
      setAllBookings(Array.isArray(res.data) ? res.data : []);
    } catch {
      // Ignore silent background alert refresh failures
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setAllBookings([]);
      return;
    }
    fetchOverdueCheck();
    const timer = setInterval(fetchOverdueCheck, 60000);
    window.addEventListener('raxwo_data_updated', fetchOverdueCheck);
    window.addEventListener('focus', fetchOverdueCheck);
    return () => {
      clearInterval(timer);
      window.removeEventListener('raxwo_data_updated', fetchOverdueCheck);
      window.removeEventListener('focus', fetchOverdueCheck);
    };
  }, [isAuthenticated, fetchOverdueCheck]);

  const overdueBookings = useMemo(
    () => getOverdueBookings(allBookings),
    [allBookings]
  );

  // Keep users confined to their permitted tabs
  useEffect(() => {
    if (isAuthenticated && !hasTabPermission(userRole, userPermissions, activeTab)) {
      const fallbackTab = getFirstAllowedTab(userRole, userPermissions);
      if (fallbackTab !== activeTab) {
        setActiveTab(fallbackTab);
      }
    }
  }, [isAuthenticated, userRole, userPermissions, activeTab]);

  const handleLogout = () => {
    localStorage.removeItem('raxwo_auth_token');
    localStorage.removeItem('raxwo_user_role');
    localStorage.removeItem('raxwo_user_name');
    localStorage.removeItem('raxwo_user_avatar');
    localStorage.removeItem('raxwo_user_permissions');
    setUserName(null);
    setUserAvatar('');
    setUserPermissions(null);
    setProfileModalOpen(false);
    setIsAuthenticated(false);
    setSelectedRole(null);
    setActiveTab('dashboard');
  };

  useEffect(() => {
    const handleForceLogout = () => {
      handleLogout();
      alertDialog({
        title: 'Session Expired',
        message: 'Your session has expired or is invalid. Please log in again.',
        type: 'warning',
      });
    };
    window.addEventListener('raxwo_force_logout', handleForceLogout);
    return () => window.removeEventListener('raxwo_force_logout', handleForceLogout);
  }, []);

  // ── Session Timeout Logic Removed ──
  // User requested sessions to stay active until manual logout
  // (Previously a 15-minute inactivity timer was here)

  const renderContent = () => {
    if (!hasTabPermission(userRole, userPermissions, activeTab)) {
      const fallbackTab = getFirstAllowedTab(userRole, userPermissions);
      if (fallbackTab === 'dashboard') {
        return <Dashboard key="dashboard" role={userRole} name={userName} setActiveTab={setActiveTab} onOpenInvoices={openInvoicesPage} />;
      }
      return null;
    }

    switch (activeTab) {
      case 'dashboard': return <Dashboard key="dashboard" role={userRole} name={userName} setActiveTab={setActiveTab} onOpenInvoices={openInvoicesPage} />;
      case 'inventory': return <InventoryDashboard />;
      case 'bookings': return <BookingBook setActiveTab={setActiveTab} />;
      case 'tool-reg': return <ToolRegistration onComplete={() => setActiveTab('inventory')} />;
      case 'salaries': return <SalaryBook />;
      case 'payments':
      case 'invoices': return <InvoiceBook initialTab={activeTab === 'payments' ? 'Payments' : 'Summaries'} navContext={activeTab === 'invoices' ? invoiceNavContext : null} />;
      case 'clients': return <Clients />;
      case 'compliance': return <ComplianceBook />;
      case 'ownerUse': return <OwnerToolUse />;
      case 'employees': return <Employees />;
      case 'reports': return <FinancialReport appSettings={appSettings} />;
      case 'quotations': return <QuotationBook />;
      case 'attendance': return <AttendanceBook key="attendance-daily" mode="daily" />;
      case 'attendanceReport': return <AttendanceBook key="attendance-report" mode="report" />;
      case 'extraIncome': return <ExtraIncome />;
      case 'expenses': return <Expenses />;
      case 'accounts': return <Accounts />;
      case 'cheques': return <Cheques />;
      case 'audit': return <AuditLog />;
      case 'settings': return <Settings onSettingsUpdate={fetchSettings} />;
      default: return <Dashboard role={userRole} name={userName} setActiveTab={setActiveTab} />;
    }
  };

  if (!isAuthenticated) {
    if (!selectedRole) {
      return <RoleSelection onRoleSelect={(role) => setSelectedRole(role)} appSettings={appSettings} />;
    }
    return (
      <Login
        roleContext={selectedRole}
        onLoginSuccess={() => {
          const perms = parseStoredPermissions(localStorage.getItem('raxwo_user_permissions'));
          const role = localStorage.getItem('raxwo_user_role');
          setUserName(localStorage.getItem('raxwo_user_name'));
          setUserAvatar(localStorage.getItem('raxwo_user_avatar') || '');
          setUserPermissions(perms);
          setActiveTab(getFirstAllowedTab(role, perms));
          setIsAuthenticated(true);
        }}
        onBack={() => setSelectedRole(null)}
        appSettings={appSettings}
      />
    );
  }

  return (
    <div className={`app-layout ${isSidebarOpen ? 'sidebar-open' : ''} ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      {isSidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setIsSidebarOpen(false)} />
      )}

      <Sidebar
        activeTab={activeTab}
        setActiveTab={(tab) => {
          if (tab === 'invoices') setInvoiceNavContext({ tab: 'Summaries', search: '', key: Date.now() });
          setActiveTab(tab);
          setIsSidebarOpen(false);
        }}
        handleLogout={handleLogout}
        role={userRole}
        permissions={userPermissions}
        userName={userName}
        userAvatar={userAvatar}
        onOpenProfile={() => setProfileModalOpen(true)}
        isOpen={isSidebarOpen}
        isCollapsed={isSidebarCollapsed}
        onClose={() => setIsSidebarOpen(false)}
        onToggleCollapse={toggleSidebarCollapse}
        appSettings={appSettings}
      />

      <main className="main-content">
        <header className="main-header">
          <div className="header-left">
            <button className="mobile-menu-btn" onClick={() => setIsSidebarOpen(!isSidebarOpen)}>
              {isSidebarOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
            <button className="desktop-collapse-btn" onClick={toggleSidebarCollapse} title="Toggle Sidebar">
              <Menu size={20} />
            </button>
            <h2>{PAGE_TITLES[activeTab] || 'Dashboard'}</h2>
          </div>

          <div className="header-right">
            {overdueBookings.length > 0 && (
              <button
                type="button"
                className="overdue-bell-btn"
                onClick={() => setOverdueModalOpen(true)}
                title={`${overdueBookings.length} overdue tool return(s)`}
              >
                <Bell size={16} />
                <span>{overdueBookings.length} Overdue</span>
              </button>
            )}

            <button
              className="theme-toggle-btn"
              onClick={toggleTheme}
              aria-label="Toggle Dark Mode"
              title={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`}
            >
              {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
            </button>

            <button
              type="button"
              className="user-nav-info"
              onClick={() => setProfileModalOpen(true)}
              title="Open Profile & Branding"
            >
              <div className="nav-avatar">
                {userAvatar ? (
                  <img src={userAvatar} alt={userName || 'Admin'} className="nav-avatar-img" />
                ) : (
                  (userName || 'A')[0].toUpperCase()
                )}
              </div>
              <div className="user-details">
                <p className="user-name-text">{userName && userName !== 'null' ? userName : 'Administrator'}</p>
                <span className="user-role-text">{userRole || 'System Access'}</span>
              </div>
            </button>
          </div>
        </header>

        <div className="content-area">
          {overdueBookings.length > 0 && !overdueBannerDismissed && (
            <div className="global-overdue-banner" role="alert">
              <div className="global-overdue-left">
                <AlertTriangle size={18} />
                <div>
                  <strong>
                    Overdue Tool Return Alert ({overdueBookings.length})
                  </strong>
                  <span>
                    {' — '}
                    {overdueBookings
                      .slice(0, 3)
                      .map((b) => `${b.clientName || 'Customer'} (${b.overdueItemsSummary} · ${b.overdueDays}d late)`)
                      .join(', ')}
                    {overdueBookings.length > 3 ? ` +${overdueBookings.length - 3} more` : ''}
                  </span>
                </div>
              </div>
              <div className="global-overdue-actions">
                <button
                  type="button"
                  className="global-overdue-view-btn"
                  onClick={() => {
                    if (hasTabPermission(userRole, userPermissions, 'invoices')) {
                      const first = overdueBookings[0];
                      openInvoicesPage({
                        tab: 'Invoices',
                        search: overdueBookings.length === 1 ? (first?.invoiceNo || first?.clientName || '') : ''
                      });
                    } else {
                      setOverdueModalOpen(true);
                    }
                  }}
                >
                  Go to Invoices
                </button>
                <button
                  type="button"
                  className="global-overdue-close-btn"
                  onClick={() => setOverdueBannerDismissed(true)}
                  aria-label="Dismiss overdue banner"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          )}
          {renderContent()}
        </div>

        <Modal
          isOpen={overdueModalOpen}
          onClose={() => setOverdueModalOpen(false)}
          title={`Overdue Tool Returns (${overdueBookings.length})`}
        >
          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {overdueBookings.map((b) => (
              <div
                key={b._id || b.bookingId}
                className="overdue-modal-item"
                style={{ cursor: hasTabPermission(userRole, userPermissions, 'invoices') ? 'pointer' : 'default' }}
                onClick={() => {
                  if (hasTabPermission(userRole, userPermissions, 'invoices')) {
                    setOverdueModalOpen(false);
                    openInvoicesPage({ tab: 'Invoices', search: b.invoiceNo || b.clientName || '' });
                  }
                }}
              >
                <div className="overdue-modal-main">
                  <div className="overdue-modal-title">
                    <strong>{b.clientName || 'Unknown Customer'}</strong>
                    <span className="overdue-days-pill">
                      {b.overdueDays} {b.overdueDays === 1 ? 'Day' : 'Days'} Overdue
                    </span>
                  </div>
                  <div className="overdue-modal-meta">
                    <span>Tools: <strong>{b.overdueItemsSummary}</strong></span>
                    {b.earliestReturnDate && (
                      <span> · Due: {b.earliestReturnDate.toLocaleDateString()}</span>
                    )}
                    {b.invoiceNo && <span> · {b.invoiceNo}</span>}
                  </div>
                  {b.clientPhone && (
                    <div className="overdue-modal-phone">
                      <Phone size={13} /> <span>{b.clientPhone}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}

            <div className="modal-actions" style={{ marginTop: '8px' }}>
              <button
                type="button"
                className="cancel-btn"
                onClick={() => setOverdueModalOpen(false)}
              >
                Close
              </button>
              {hasTabPermission(userRole, userPermissions, 'invoices') && (
                <button
                  type="button"
                  className="submit-btn"
                  onClick={() => {
                    setOverdueModalOpen(false);
                    openInvoicesPage({ tab: 'Invoices', search: '' });
                  }}
                >
                  <span>Go to Invoices &amp; Payments</span>
                  <ArrowRight size={16} />
                </button>
              )}
              {hasTabPermission(userRole, userPermissions, 'bookings') && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    setOverdueModalOpen(false);
                    setActiveTab('bookings');
                  }}
                >
                  <span>Rentals &amp; Bookings</span>
                </button>
              )}
            </div>
          </div>
        </Modal>
        <AdminProfileModal
          isOpen={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          userName={userName}
          userRole={userRole}
          userAvatar={userAvatar}
          appSettings={appSettings}
          onProfileSaved={(updated) => {
            if (updated?.name) {
              localStorage.setItem('raxwo_user_name', updated.name);
              setUserName(updated.name);
            }
            if (updated?.avatar !== undefined) {
              localStorage.setItem('raxwo_user_avatar', updated.avatar || '');
              setUserAvatar(updated.avatar || '');
            }
            if (updated?.settings) {
              setAppSettings(updated.settings);
            } else {
              fetchSettings();
            }
          }}
        />
      </main>
    </div>
  );
};

export default App;
