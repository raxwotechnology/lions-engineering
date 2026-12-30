import React, { useState, useEffect } from 'react';
import {
  PERMISSION_GROUPS,
  ALL_PERMISSION_KEYS,
  DEFAULT_STAFF_PERMISSIONS,
  isAdminOrManagerRole
} from '../utils/permissions';
import '../styles/forms.css';
import DateInputDMY from './DateInputDMY';

const EmployeeForm = ({ onSubmit, onCancel, initialData }) => {
  const [formData, setFormData] = useState({
    name: '', nic: '', role: 'Technician', contact: '',
    joinedDate: new Date().toISOString().split('T')[0],
    status: 'Active', username: '', password: '',
    basicSalary: 0, hourlyRate: 0,
    salaryCategory: 'Monthly',
    permissions: [...DEFAULT_STAFF_PERMISSIONS]
  });

  useEffect(() => {
    if (initialData) {
      setFormData({
        ...initialData,
        username: initialData.username || '',
        password: '',
        salaryCategory: initialData.salaryCategory || 'Monthly',
        permissions: Array.isArray(initialData.permissions)
          ? initialData.permissions
          : [...DEFAULT_STAFF_PERMISSIONS],
        joinedDate: initialData.joinedDate
          ? new Date(initialData.joinedDate).toISOString().split('T')[0]
          : new Date().toISOString().split('T')[0]
      });
    } else {
      setFormData({
        name: '', nic: '', role: 'Technician', contact: '',
        joinedDate: new Date().toISOString().split('T')[0],
        status: 'Active', username: '', password: '',
        basicSalary: 0, hourlyRate: 0,
        salaryCategory: 'Monthly',
        permissions: [...DEFAULT_STAFF_PERMISSIONS]
      });
    }
  }, [initialData]);

  const handleChange = (e) => {
    const { name, value, type } = e.target;
    setFormData({ 
      ...formData, 
      [name]: type === 'number' ? (value === '' ? '' : parseFloat(value)) : value 
    });
  };

  const fullRoleAccess = isAdminOrManagerRole(formData.role);
  const selectedPermissions = fullRoleAccess
    ? ALL_PERMISSION_KEYS
    : (Array.isArray(formData.permissions) ? formData.permissions : []);

  const togglePermission = (key) => {
    if (fullRoleAccess) return;
    setFormData(prev => {
      const current = Array.isArray(prev.permissions) ? prev.permissions : [];
      const next = current.includes(key)
        ? current.filter(k => k !== key)
        : [...current, key];
      return { ...prev, permissions: next };
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const submittableData = {
      ...formData,
      permissions: fullRoleAccess ? ALL_PERMISSION_KEYS : selectedPermissions
    };
    if (!submittableData.password && initialData) {
      delete submittableData.password;
    }
    onSubmit(submittableData);
  };

  return (
    <form className="hire-form" onSubmit={handleSubmit}>
      <div className="hire-form-scroll">
        
        <div className="form-section">
          <p className="form-section-title">Personal Details</p>
          <div className="form-grid-2">
            <div className="form-group">
              <label>Full Name *</label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="e.g. Kamal Perera"
                required
              />
            </div>
            <div className="form-group">
              <label>NIC Number</label>
              <input
                type="text"
                name="nic"
                value={formData.nic}
                onChange={handleChange}
                placeholder="e.g. 991234567V"
              />
            </div>
          </div>
        </div>

        <div className="form-section">
          <p className="form-section-title">Work Information</p>
          <div className="form-grid-2">
            <div className="form-group">
              <label>Role</label>
              <select name="role" value={formData.role} onChange={handleChange}>
                <option value="Technician">Technician</option>
                <option value="Operator">Operator</option>
                <option value="Helper">Staff / Helper</option>
                <option value="Cashier">Cashier</option>
                <option value="Mechanic">Mechanic</option>
                <option value="Manager">Manager</option>
                <option value="Admin">Admin</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="form-group">
              <label>Status</label>
              <select name="status" value={formData.status} onChange={handleChange}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>

        <div className="form-section">
          <p className="form-section-title">Salary Configuration</p>
          <div className="form-grid-3">
            <div className="form-group">
              <label>Basic Salary (Monthly)</label>
              <input type="number" name="basicSalary" value={formData.basicSalary} onChange={handleChange} placeholder="e.g. 30000" />
            </div>
            <div className="form-group">
              <label>Hourly Rate (Rentals)</label>
              <input type="number" name="hourlyRate" value={formData.hourlyRate} onChange={handleChange} placeholder="e.g. 200" />
            </div>
            <div className="form-group">
              <label>Salary Cycle</label>
              <select name="salaryCategory" value={formData.salaryCategory} onChange={handleChange}>
                <option value="Monthly">Monthly</option>
                <option value="Weekly">Weekly</option>
                <option value="Day Payment">Day Payment</option>
              </select>
            </div>
          </div>
        </div>

        <div className="form-section">
          <p className="form-section-title">Logistics & Contact</p>
          <div className="form-grid-2">
            <div className="form-group">
              <label>Contact Number</label>
              <input
                type="text"
                name="contact"
                value={formData.contact}
                onChange={handleChange}
                placeholder="e.g. 077 123 4567"
              />
            </div>
            <div className="form-group">
              <label>Joined Date</label>
              <DateInputDMY
                name="joinedDate"
                value={formData.joinedDate}
                onChange={handleChange}
              />
            </div>
          </div>
        </div>

        <div className="form-section">
          <p className="form-section-title">System Access (Optional)</p>
          <div className="form-grid-2">
            <div className="form-group">
              <label>Username</label>
              <input
                type="text"
                name="username"
                value={formData.username}
                onChange={handleChange}
                placeholder="Login username"
              />
            </div>
            <div className="form-group">
              <label>Password {initialData && '(Leave blank to keep current)'}</label>
              <input
                type="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Login password"
                required={!initialData && formData.username}
              />
            </div>
          </div>
        </div>

        <div className="form-section">
          <p className="form-section-title">Website Permissions</p>
          {fullRoleAccess ? (
            <div className="permissions-admin-note">
              <strong>{formData.role}</strong> role automatically has full access to all website functions.
            </div>
          ) : (
            <div className="permissions-toolbar">
              <span className="permissions-count">
                {selectedPermissions.length} / {ALL_PERMISSION_KEYS.length} functions enabled
              </span>
              <div className="permissions-quick-actions">
                <button
                  type="button"
                  className="perm-action-btn"
                  onClick={() => setFormData(prev => ({ ...prev, permissions: [...ALL_PERMISSION_KEYS] }))}
                >
                  Select All
                </button>
                <button
                  type="button"
                  className="perm-action-btn"
                  onClick={() => setFormData(prev => ({ ...prev, permissions: [...DEFAULT_STAFF_PERMISSIONS] }))}
                >
                  Default Staff
                </button>
                <button
                  type="button"
                  className="perm-action-btn"
                  onClick={() => setFormData(prev => ({ ...prev, permissions: [] }))}
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="permissions-groups-list">
            {PERMISSION_GROUPS.map(group => (
              <div key={group.title} className="permissions-group">
                <div className="permissions-group-title">{group.title}</div>
                <div className="permissions-grid">
                  {group.items.map(item => {
                    const checked = selectedPermissions.includes(item.key);
                    return (
                      <label
                        key={item.key}
                        className={`permission-chip ${checked ? 'checked' : ''} ${fullRoleAccess ? 'disabled' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={fullRoleAccess}
                          onChange={() => togglePermission(item.key)}
                        />
                        <span>{item.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>

      <div className="hire-form-footer">
        <div className="total-display">
          <span>Registration</span>
          <strong>{formData.role || 'New Staff'}</strong>
        </div>
        <div className="modal-actions">
          <button type="button" className="cancel-btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="submit-btn">
            {initialData ? 'Update Record' : 'Register Staff'}
          </button>
        </div>
      </div>
    </form>
  );
};

export default EmployeeForm;
