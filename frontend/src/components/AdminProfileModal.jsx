import React, { useState, useEffect } from 'react';
import Modal from './Modal';
import api from '../services/api';
import { toast } from '../utils/feedback';
import logoUrl from '../logo.png';
import { User, Image as ImageIcon, Building2, Trash2, Upload } from 'lucide-react';
import '../styles/forms.css';

const AdminProfileModal = ({
  isOpen,
  onClose,
  userName,
  userRole,
  userAvatar,
  appSettings,
  onProfileSaved
}) => {
  const isAdmin = String(userRole || '').trim().toLowerCase() === 'admin';
  const [name, setName] = useState(userName || 'Master Admin');
  const [avatar, setAvatar] = useState(userAvatar || '');
  const [companyName, setCompanyName] = useState(
    appSettings?.companyName || 'LIONS ENGINEERING & TOOL CENTER'
  );
  const [logo, setLogo] = useState(appSettings?.logo || '');
  const [phonesText, setPhonesText] = useState(
    Array.isArray(appSettings?.phones) ? appSettings.phones.join(', ') : '074 1620948'
  );
  const [address, setAddress] = useState(
    appSettings?.address || 'No: 100/31/C/1, Weralupitiya, Avissawella.'
  );
  const [email, setEmail] = useState(
    appSettings?.email || 'lionsengineeringcompany@gmail.com'
  );
  const [regNo, setRegNo] = useState(appSettings?.regNo || 'WP/COL/SE/2025/00172');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(userName && userName !== 'null' ? userName : 'Master Admin');
      setAvatar(userAvatar || '');
      setCompanyName(appSettings?.companyName || 'LIONS ENGINEERING & TOOL CENTER');
      setLogo(appSettings?.logo || '');
      setPhonesText(Array.isArray(appSettings?.phones) ? appSettings.phones.join(', ') : '074 1620948');
      setAddress(appSettings?.address || 'No: 100/31/C/1, Weralupitiya, Avissawella.');
      setEmail(appSettings?.email || 'lionsengineeringcompany@gmail.com');
      setRegNo(appSettings?.regNo || 'WP/COL/SE/2025/00172');
    }
  }, [isOpen, userName, userAvatar, appSettings]);

  const handleImagePick = (e, setter) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.warning('Image must be under 2MB.');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setter(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) {
      toast.warning('Name is required.');
      return;
    }
    if (isAdmin && !companyName.trim()) {
      toast.warning('Company name is required.');
      return;
    }

    setSaving(true);
    try {
      const parsedPhones = phonesText
        .split(/[,/\n]+/)
        .map((p) => p.trim())
        .filter(Boolean);

      const adminCompanyFields = isAdmin
        ? {
            companyName: companyName.trim(),
            logo,
            phones: parsedPhones,
            address: address.trim(),
            email: email.trim(),
            regNo: regNo.trim()
          }
        : {};

      const payload = {
        name: name.trim(),
        avatar,
        ...adminCompanyFields
      };
      const res = await api.put('auth/profile', payload);
      let updatedSettings = res.data?.settings;
      if (isAdmin) {
        try {
          const sRes = await api.put('settings', adminCompanyFields);
          if (sRes.data) updatedSettings = sRes.data;
        } catch {
          // Fallback already saved via auth/profile
        }
      }
      if (onProfileSaved) {
        onProfileSaved({ ...res.data, settings: updatedSettings });
      }
      toast.success('Profile & company details updated successfully!');
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isAdmin ? 'Admin Profile & Branding' : 'My Profile'}
    >
      <form className="hire-form" onSubmit={handleSubmit}>
        <div className="hire-form-scroll" style={{ padding: '16px 20px' }}>
          <div className="form-section" style={{ padding: '14px 16px', marginBottom: '12px' }}>
            <p className="form-section-title" style={{ marginBottom: '12px' }}>
              <User size={14} /> Profile Identity
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '12px', flexWrap: 'wrap' }}>
              <div
                style={{
                  width: '54px',
                  height: '54px',
                  borderRadius: '14px',
                  overflow: 'hidden',
                  border: '2px solid var(--accent-border)',
                  background: 'var(--accent-gradient)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.3rem',
                  fontWeight: 900,
                  flexShrink: 0
                }}
              >
                {avatar ? (
                  <img
                    src={avatar}
                    alt="Profile Avatar"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  (name || 'A')[0].toUpperCase()
                )}
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  id="admin-avatar-upload"
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleImagePick(e, setAvatar)}
                />
                <label
                  htmlFor="admin-avatar-upload"
                  className="add-btn"
                  style={{ height: '34px', padding: '0 12px', fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Upload size={14} />
                  <span>Change Photo</span>
                </label>
                {avatar && (
                  <button
                    type="button"
                    className="cancel-btn"
                    style={{ height: '34px', padding: '0 10px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    onClick={() => setAvatar('')}
                  >
                    <Trash2 size={13} />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Display Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Master Admin"
                style={{ height: '40px' }}
                required
              />
            </div>
          </div>

          {isAdmin && (
            <div className="form-section" style={{ padding: '14px 16px', marginBottom: 0 }}>
              <p className="form-section-title" style={{ marginBottom: '12px' }}>
                <Building2 size={14} /> Company Details &amp; Logo
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '12px', flexWrap: 'wrap' }}>
                <div
                  style={{
                    width: '62px',
                    height: '54px',
                    borderRadius: '12px',
                    overflow: 'hidden',
                    border: '1.5px solid var(--border)',
                    background: 'var(--bg-main)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '4px',
                    flexShrink: 0
                  }}
                >
                  <img
                    src={logo || logoUrl}
                    alt="Company Logo"
                    style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    id="profile-logo-upload"
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => handleImagePick(e, setLogo)}
                  />
                  <label
                    htmlFor="profile-logo-upload"
                    className="add-btn"
                    style={{ height: '34px', padding: '0 12px', fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <ImageIcon size={14} />
                    <span>Change Logo</span>
                  </label>
                  {logo && (
                    <button
                      type="button"
                      className="cancel-btn"
                      style={{ height: '34px', padding: '0 10px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                      onClick={() => setLogo('')}
                    >
                      <Trash2 size={13} />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Company / Brand Name *</label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. LION TOOLS"
                    style={{ height: '40px' }}
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Email / Gmail</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. company@gmail.com"
                    style={{ height: '40px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px', marginTop: '10px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Phone Number(s)</label>
                  <input
                    type="text"
                    value={phonesText}
                    onChange={(e) => setPhonesText(e.target.value)}
                    placeholder="e.g. 074 1620948"
                    style={{ height: '40px' }}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Business Reg No</label>
                  <input
                    type="text"
                    value={regNo}
                    onChange={(e) => setRegNo(e.target.value)}
                    placeholder="e.g. WP/COL/SE/2025/00172"
                    style={{ height: '40px' }}
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginTop: '10px', marginBottom: 0 }}>
                <label>Company Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. No: 100/31/C/1, Weralupitiya, Avissawella."
                  style={{ height: '40px' }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="hire-form-footer" style={{ padding: '12px 20px' }}>
          <div className="total-display">
            <span>{userRole || 'Admin'}</span>
            <strong>{name.trim() || 'Admin'}</strong>
          </div>
          <div className="modal-actions">
            <button type="button" className="cancel-btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="submit-btn" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};

export default AdminProfileModal;
