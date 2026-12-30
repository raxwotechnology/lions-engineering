import React, { useRef } from 'react';
import { Calendar } from 'lucide-react';
import { formatDateDMY } from '../utils/dateFormat';
import './DateInputDMY.css';

/**
 * Reusable date picker that visually displays dates as DD/MM/YYYY
 * regardless of OS/browser locale while retaining native date picker behavior.
 */
const DateInputDMY = ({
  value = '',
  onChange,
  placeholder = 'dd/mm/yyyy',
  className = '',
  style = {},
  showIcon = true,
  ...rest
}) => {
  const inputRef = useRef(null);
  const displayText = value ? formatDateDMY(value, placeholder) : placeholder;

  const openPicker = () => {
    const el = inputRef.current;
    if (!el || rest.disabled) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch {
        // Fallback below
      }
    }
    el.focus();
    el.click();
  };

  return (
    <div
      className={`dmy-date-field ${!value ? 'is-empty' : ''} ${showIcon ? 'has-icon' : ''} ${rest.disabled ? 'is-disabled' : ''} ${className}`}
      style={style}
      onClick={openPicker}
    >
      {showIcon && <Calendar size={15} className="dmy-date-icon" />}
      <span className="dmy-date-display">{displayText}</span>
      <input
        ref={inputRef}
        type="date"
        value={value || ''}
        onChange={onChange}
        className="dmy-date-native"
        {...rest}
      />
    </div>
  );
};

export default DateInputDMY;
