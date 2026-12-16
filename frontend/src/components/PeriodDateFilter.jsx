import React from 'react';
import { Calendar } from 'lucide-react';
import { toLocalYMD } from '../utils/periodFilter';

const PeriodDateFilter = ({ selectedDate, onDateChange }) => {
  const todayYMD = toLocalYMD(new Date());

  return (
    <div className="period-filter-bar period-date-only">
      <div className="period-date-group">
        <div className="period-select-wrapper period-date-wrapper">
          <Calendar size={16} />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => onDateChange(e.target.value)}
            title="Filter by specific day"
            aria-label="Daily filter"
          />
        </div>
        <button
          type="button"
          className={`period-quick-btn ${selectedDate === todayYMD ? 'active' : ''}`}
          onClick={() => onDateChange(selectedDate === todayYMD ? '' : todayYMD)}
          title="Show today's records"
        >
          Today
        </button>
        {selectedDate && (
          <button
            type="button"
            className="period-clear-btn"
            onClick={() => onDateChange('')}
            title="Clear date filter"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
};

export default PeriodDateFilter;
