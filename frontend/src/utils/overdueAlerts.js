export const getBookingOverdueInfo = (booking, referenceDate = new Date()) => {
  if (!booking) return null;
  const status = String(booking.status || '').trim();
  if (status === 'Returned' || status === 'Cancelled' || status === 'Completed') {
    return null;
  }

  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);

  const items = Array.isArray(booking.items) ? booking.items : [];
  const accessories = Array.isArray(booking.accessories) ? booking.accessories : [];
  const soldItems = Array.isArray(booking.soldItems) ? booking.soldItems : [];

  // Outright sales with no rented tools/accessories have nothing to return
  if (items.length === 0 && accessories.length === 0 && soldItems.length > 0) {
    return null;
  }

  let maxOverdueDays = 0;
  let earliestReturnDate = null;
  const overdueLabels = [];

  const checkEntry = (entry, fallbackLabel) => {
    const qty = Number(entry.quantity) || 1;
    const retQty = Number(entry.returnedQuantity) || 0;
    if (retQty >= qty || entry.returnStatus === 'Returned') return;

    const rawRet = entry.expectedReturnDate || booking.returnDate;
    if (!rawRet) return;
    const exp = new Date(rawRet);
    if (isNaN(exp.getTime())) return;
    exp.setHours(0, 0, 0, 0);

    if (today > exp) {
      const days = Math.max(1, Math.ceil((today - exp) / (1000 * 60 * 60 * 24)));
      if (days > maxOverdueDays) maxOverdueDays = days;
      if (!earliestReturnDate || exp < earliestReturnDate) earliestReturnDate = exp;
      overdueLabels.push(entry.toolNumber || entry.name || entry.model || fallbackLabel);
    }
  };

  if (items.length > 0 || accessories.length > 0) {
    items.forEach((it) => checkEntry(it, 'Tool'));
    accessories.forEach((ac) => checkEntry(ac, 'Accessory'));
  } else if (booking.returnDate) {
    const exp = new Date(booking.returnDate);
    if (!isNaN(exp.getTime())) {
      exp.setHours(0, 0, 0, 0);
      if (today > exp) {
        maxOverdueDays = Math.max(1, Math.ceil((today - exp) / (1000 * 60 * 60 * 24)));
        earliestReturnDate = exp;
        const singleTool =
          (typeof booking.tool === 'object' && booking.tool?.number) ||
          booking.toolNo ||
          'Tool';
        overdueLabels.push(singleTool);
      }
    }
  }

  if (maxOverdueDays <= 0) return null;

  return {
    ...booking,
    overdueDays: maxOverdueDays,
    earliestReturnDate,
    overdueItemsSummary: overdueLabels.filter(Boolean).join(', ') || 'Rental Tool'
  };
};

export const getOverdueBookings = (bookings, referenceDate = new Date()) => {
  if (!Array.isArray(bookings)) return [];
  return bookings
    .map((b) => getBookingOverdueInfo(b, referenceDate))
    .filter(Boolean)
    .sort((a, b) => b.overdueDays - a.overdueDays);
};
