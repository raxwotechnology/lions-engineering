import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import logoUrl from '../logo.png';
import { amountToWords } from './numberToWords';
import api from '../services/api';
import { toast } from './feedback';
import { formatDateYMD } from './dateFormat';
import { wrapCanvasLines, drawSmartPdfText, buildUnicodeAutoTableSupport } from './pdfUnicodeHelper';

const COMPANY_DETAILS = {
  name: 'LIONS ENGINEERING & TOOL CENTER',
  address: 'No: 100/31/C/1, Weralupitiya, Avissawella.',
  phones: ['074 1620948'],
  email: 'lionsengineeringcompany@gmail.com',
  regNo: 'WP/COL/SE/2025/00172'
};

const THEME = {
  primary: [15, 78, 148],   // Corporate Blue
  secondary: [237, 125, 49], // Vibrant Orange
  light: [248, 250, 252], 
  text: [30, 41, 59]
};

const normalizeLogoForJsPDF = (logo) => {
  try {
    if (!logo || typeof logo !== 'string') return null;
    // Expect settings.logo from Settings.jsx to be a data URL
    const match = logo.match(/^data:image\/(png|jpeg|jpg|webp);base64,/i);
    if (!match) {
      return { data: logo, format: 'PNG' };
    }
    const ext = match[1].toLowerCase();
    const format = ext === 'jpeg' || ext === 'jpg' ? 'JPEG' : 'PNG';
    return { data: logo, format };
  } catch {
    return null;
  }
};

const SPECIAL_NOTES_TITLE = 'විශේෂ සටහන්  /  Special Notes:';
const SPECIAL_NOTES_ITEMS = [
  {
    num: '1.',
    si: 'මිලදී ගත් භාණ්ඩ නැවත භාරගනු හෝ මුදල් ආපසු ගෙවනු නොලැබේ.',
    en: 'Goods once sold will not be taken back or refunded.'
  },
  {
    num: '2.',
    si: 'භාණ්ඩ මාරු කරනු ලබන්නේ දින 3ක් ඇතුළත, මෙම බිල්පත ඉදිරිපත් කිරීමෙන් පමණි.',
    en: 'Items exchanged within 3 days with this bill only.'
  },
  {
    num: '3.',
    si: 'භාවිතා කරන ලද හා හානි වූ භාණ්ඩ මාරු කරනු නොලැබේ.',
    en: 'Used or damaged items will not be exchanged.'
  }
];

// Render bilingual Sinhala + English special notes as crisp high-DPI PNG for jsPDF
const createSpecialNotesImage = (widthMm, { compact = false } = {}) => {
  try {
    const PX_PER_MM = 3.7795275591;
    const SCALE = 4;
    const canvasWidth = Math.max(200, Math.round(widthMm * PX_PER_MM * SCALE));
    const fontFamily = "'Nirmala UI', 'Iskoola Pota', 'Noto Sans Sinhala', 'Segoe UI', Arial, sans-serif";
    const titleFont = `${compact ? '700 31px' : '700 44px'} ${fontFamily}`;
    const numFont = `${compact ? '700 28px' : '700 40px'} ${fontFamily}`;
    const siFont = `${compact ? '700 28px' : '600 41px'} ${fontFamily}`;
    const enFont = `${compact ? '600 22px' : '500 32px'} ${fontFamily}`;

    const titleLineHeight = compact ? 44 : 56;
    const siLineHeight = compact ? 40 : 52;
    const enLineHeight = compact ? 31 : 40;
    const itemGap = compact ? 10 : 14;
    const topPad = compact ? 10 : 16;
    const bottomPad = compact ? 10 : 12;
    const leftPad = 4;
    const textX = compact ? 40 : 56;
    const textMaxWidth = canvasWidth - textX - 4;

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    if (!mCtx) return null;

    const prepared = SPECIAL_NOTES_ITEMS.map((item) => {
      mCtx.font = siFont;
      const siLines = wrapCanvasLines(mCtx, item.si, textMaxWidth);
      mCtx.font = enFont;
      const enLines = wrapCanvasLines(mCtx, `(${item.en})`, textMaxWidth);
      return { num: item.num, siLines, enLines };
    });

    let totalHeightPx = topPad + titleLineHeight;
    prepared.forEach((item, idx) => {
      totalHeightPx += item.siLines.length * siLineHeight + item.enLines.length * enLineHeight;
      if (idx < prepared.length - 1) totalHeightPx += itemGap;
    });
    totalHeightPx += bottomPad;

    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = totalHeightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'top';

    let y = topPad;
    ctx.font = titleFont;
    ctx.fillStyle = compact ? '#000000' : '#0f4e94';
    ctx.fillText(SPECIAL_NOTES_TITLE, leftPad, y);
    y += titleLineHeight;

    prepared.forEach((item, idx) => {
      ctx.font = numFont;
      ctx.fillStyle = compact ? '#000000' : '#0f4e94';
      ctx.fillText(item.num, leftPad, y + 1);

      ctx.font = siFont;
      ctx.fillStyle = compact ? '#000000' : '#0f172a';
      item.siLines.forEach((line) => {
        ctx.fillText(line, textX, y);
        y += siLineHeight;
      });

      ctx.font = enFont;
      ctx.fillStyle = compact ? '#1e293b' : '#475569';
      item.enLines.forEach((line) => {
        ctx.fillText(line, textX, y);
        y += enLineHeight;
      });

      if (idx < prepared.length - 1) y += itemGap;
    });

    return {
      dataUrl: canvas.toDataURL('image/png'),
      widthMm,
      heightMm: totalHeightPx / (PX_PER_MM * SCALE)
    };
  } catch (err) {
    console.warn('Special notes canvas render skipped:', err);
    return null;
  }
};

const createToolRentalTermsImage = (widthMm, { dailyRate = 0, deposit = 0, compact = false } = {}) => {
  try {
    const PX_PER_MM = 3.7795275591;
    const SCALE = 4;
    const canvasWidth = Math.max(400, Math.round(widthMm * PX_PER_MM * SCALE));
    const fontFamily = "'Nirmala UI', 'Iskoola Pota', 'Noto Sans Sinhala', 'Segoe UI', Arial, sans-serif";

    const titleFont = `${compact ? '700 32px' : '700 44px'} ${fontFamily}`;
    const numFont = `${compact ? '700 28px' : '700 38px'} ${fontFamily}`;
    const bodyFont = `${compact ? '600 28px' : '600 38px'} ${fontFamily}`;
    const noticeFont = `${compact ? '700 27px' : '700 38px'} ${fontFamily}`;

    const rateText = dailyRate > 0 ? `${Number(dailyRate).toLocaleString()}/=` : '...............';
    const depositText = deposit > 0 ? `${Number(deposit).toLocaleString()}/=` : '...............';

    const termsItems = [
      {
        num: '01.',
        text: `දිනකට / කුලිය වශයෙන් රු. ${rateText} බැගින් උපකරණ රැගෙන ගිය දිනයද, ආපසු භාර දෙන දිනයද ඇතුළුව උපකරණය ගණුදෙනුකරු / භාරකරු භාරයේ තබාගන්නා කාලය සඳහා කුලීමුදල්, උපකරණ ආපසු භාරදෙන අවස්ථාවේදී සම්පූර්ණයෙන්ම පියවීමට ගණුදෙනුකරු බැඳී සිටී.`
      },
      {
        num: '02.',
        text: 'ඔබ තබන තැන්පතු මුදල වලංගු වන්නේ දින 10 ක කාලයක් පමණි.'
      },
      {
        num: '03.',
        text: 'උපකරණ ගණුදෙනුකරු භාරයට ගත් පසු අප ආයතනයට භාරගන්නා අවස්ථාව දක්වා උපකරණයට සිදුවන හානි සඳහා ගණුදෙනුකරු වගකීමට බැඳී සිටී.'
      },
      {
        num: '04.',
        text: 'යම් ආකාරයකින් උපකරණය නැති වුවහොත් ඒ සඳහා නව උපකරණයක් සැපයීමට හෝ නව උපකරණයේ මිලට සමාන මුදලක් සමාගමට ගෙවීමට ගණුදෙනුකරු බැඳී සිටී.'
      },
      {
        num: '05.',
        text: `උපකරණය රැගෙනයාමේදී මූලික තැන්පතු මුදල ලෙස රු. ${depositText} ක මුදලක් ගෙවා රිසිට් පතක් ලබා ගත යුතු අතර යන්ත්‍රය ආපසු භාරදෙන අවස්ථාවේදී එය ආයතනයට ඉදිරිපත් කළ යුතුය. (තැන්පත් මුදලින් කුලී සඳහා අඩු කර ගත් පසු ඉතිරි මුදලක් වේ නම් එය ආපසු ගෙවීමේදී තැන්පතු මුදල දුන් තැනැත්තා රිසිට්පත ඉදිරිපත් නොකරන අවස්ථා වලදී ගෙවීම් ප්‍රතික්ෂේප කරනු ලැබේ.)`
      }
    ];

    const noticeLinesGroup1 = [
      'කුලියට ගෙනයන',
      'උපකරණ',
      'පෙ.ව 8.30ට පෙර',
      'භාර දෙන්න.'
    ];
    const noticeLinesGroup2 = [
      'ඉන්පසු භාරදෙන',
      'උපකරණ සඳහා',
      'එදිනටත්',
      'අය කිරීමට',
      'සිදුවනු ඇත.'
    ];

    const topPad = compact ? 12 : 14;
    const bottomPad = compact ? 12 : 12;
    const leftPad = compact ? 6 : 8;
    const numX = leftPad;
    const textX = leftPad + (compact ? 48 : 68);
    const rightBoxWidth = Math.round(canvasWidth * (compact ? 0.28 : 0.29));
    const colGap = compact ? 24 : 44;
    const leftColEnd = canvasWidth - rightBoxWidth - colGap;
    const textMaxWidth = leftColEnd - textX;

    const titleLineHeight = compact ? 48 : 58;
    const bodyLineHeight = compact ? 40 : 46;
    const itemGap = compact ? 13 : 10;

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    if (!mCtx) return null;

    mCtx.font = bodyFont;
    const prepared = termsItems.map((it) => ({
      num: it.num,
      lines: wrapCanvasLines(mCtx, it.text, textMaxWidth)
    }));

    let leftHeight = topPad + titleLineHeight;
    prepared.forEach((it, idx) => {
      leftHeight += it.lines.length * bodyLineHeight;
      if (idx < prepared.length - 1) leftHeight += itemGap;
    });
    leftHeight += bottomPad;

    const noticeLineHeight = compact ? 39 : 48;
    const noticeInnerPadY = compact ? 18 : 26;
    const noticeMinHeight =
      noticeInnerPadY * 2 +
      noticeLinesGroup1.length * noticeLineHeight +
      (compact ? 22 : 26) +
      noticeLinesGroup2.length * noticeLineHeight;

    const totalHeightPx = Math.max(leftHeight, noticeMinHeight + topPad + bottomPad);

    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = totalHeightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'top';

    // Left Column: Title + 01..05
    let y = topPad;
    ctx.font = titleFont;
    ctx.fillStyle = compact ? '#000000' : '#0f4e94';
    ctx.fillText('කුලී කොන්දේසි  /  RENTAL TERMS & CONDITIONS', leftPad, y);
    y += titleLineHeight - (compact ? 6 : 10);
    ctx.strokeStyle = compact ? '#0f172a' : '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftPad, y);
    ctx.lineTo(leftColEnd, y);
    ctx.stroke();
    y += compact ? 14 : 14;

    prepared.forEach((it, idx) => {
      ctx.font = numFont;
      ctx.fillStyle = compact ? '#000000' : '#0f4e94';
      ctx.fillText(it.num, numX, y);

      ctx.font = bodyFont;
      ctx.fillStyle = compact ? '#000000' : '#0f172a';
      it.lines.forEach((line) => {
        ctx.fillText(line, textX, y);
        y += bodyLineHeight;
      });
      if (idx < prepared.length - 1) y += itemGap;
    });

    // Right Column: Rounded 8:30 AM Return Notice Box
    const boxX = canvasWidth - rightBoxWidth - 8;
    const boxW = rightBoxWidth;
    const boxH = Math.min(totalHeightPx - topPad - bottomPad, Math.max(noticeMinHeight, totalHeightPx - topPad - bottomPad - 12));
    const boxY = Math.round((totalHeightPx - boxH) / 2);
    const radius = compact ? 18 : 28;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(boxX + radius, boxY);
    ctx.lineTo(boxX + boxW - radius, boxY);
    ctx.quadraticCurveTo(boxX + boxW, boxY, boxX + boxW, boxY + radius);
    ctx.lineTo(boxX + boxW, boxY + boxH - radius);
    ctx.quadraticCurveTo(boxX + boxW, boxY + boxH, boxX + boxW - radius, boxY + boxH);
    ctx.lineTo(boxX + radius, boxY + boxH);
    ctx.quadraticCurveTo(boxX, boxY + boxH, boxX, boxY + boxH - radius);
    ctx.lineTo(boxX, boxY + radius);
    ctx.quadraticCurveTo(boxX, boxY, boxX + radius, boxY);
    ctx.closePath();
    ctx.fillStyle = compact ? '#ffffff' : '#eff6ff';
    ctx.fill();
    ctx.lineWidth = compact ? 3 : 4;
    ctx.strokeStyle = compact ? '#0f172a' : '#0f4e94';
    ctx.stroke();
    ctx.restore();

    ctx.font = noticeFont;
    ctx.textAlign = 'center';
    const centerX = boxX + boxW / 2;
    const dividerGap = compact ? 22 : 26;
    const contentH =
      noticeLinesGroup1.length * noticeLineHeight +
      dividerGap +
      noticeLinesGroup2.length * noticeLineHeight;
    let ny = boxY + Math.round((boxH - contentH) / 2);

    ctx.fillStyle = compact ? '#000000' : '#0f4e94';
    noticeLinesGroup1.forEach((line) => {
      ctx.fillText(line, centerX, ny);
      ny += noticeLineHeight;
    });

    ctx.strokeStyle = compact ? '#334155' : '#bfdbfe';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(boxX + (compact ? 24 : 48), ny + Math.round(dividerGap * 0.42));
    ctx.lineTo(boxX + boxW - (compact ? 24 : 48), ny + Math.round(dividerGap * 0.42));
    ctx.stroke();

    ny += dividerGap;
    ctx.fillStyle = compact ? '#000000' : '#0f172a';
    noticeLinesGroup2.forEach((line) => {
      ctx.fillText(line, centerX, ny);
      ny += noticeLineHeight;
    });
    ctx.textAlign = 'left';

    return {
      dataUrl: canvas.toDataURL('image/png'),
      widthMm,
      heightMm: totalHeightPx / (PX_PER_MM * SCALE)
    };
  } catch (err) {
    console.warn('Tool rental terms canvas render skipped:', err);
    return null;
  }
};

const createRentalTopStripImage = (widthMm, { pickupDate, actualReturnDate, compact = false } = {}) => {
  try {
    const PX_PER_MM = 3.7795275591;
    const SCALE = 4;
    const canvasWidth = Math.max(400, Math.round(widthMm * PX_PER_MM * SCALE));
    const fontFamily = "'Nirmala UI', 'Iskoola Pota', 'Noto Sans Sinhala', 'Segoe UI', Arial, sans-serif";
    const row1Font = `700 35px ${fontFamily}`;
    const row2Font = `700 36px ${fontFamily}`;

    const padX = 16;
    const padY = 14;
    const row1H = 44;
    const rowGap = 10;
    const row2H = 44;
    const totalHeightPx = padY * 2 + row1H + rowGap + row2H;

    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = totalHeightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'top';

    const pickupStr = pickupDate ? safeDate(pickupDate) : '....................';
    let returnDateStr = '....................';
    let returnTimeStr = '..............';
    if (actualReturnDate) {
      const retObj = new Date(actualReturnDate);
      if (!isNaN(retObj.getTime())) {
        returnDateStr = safeDate(retObj);
        const hrs = String(retObj.getHours()).padStart(2, '0');
        const mins = String(retObj.getMinutes()).padStart(2, '0');
        if (hrs !== '00' || mins !== '00') {
          returnTimeStr = `${hrs}:${mins}`;
        }
      }
    }

    const leftText = `උපකරණ රැගෙන ගිය දිනය :  ${pickupStr}`;
    const rightText = `උපකරණ භාරදුන් දිනය :  ${returnDateStr}     වේලාව :  ${returnTimeStr}`;
    const hoursText = 'දිනක කාලය පෙ.ව. 8.00 සිට ප.ව. 5.00 දක්වා';

    ctx.font = row1Font;
    ctx.fillStyle = compact ? '#000000' : '#0f172a';
    ctx.textAlign = 'left';
    ctx.fillText(leftText, padX, padY);
    ctx.textAlign = 'right';
    ctx.fillText(rightText, canvasWidth - padX, padY);

    ctx.font = row2Font;
    ctx.fillStyle = compact ? '#000000' : '#0f4e94';
    ctx.textAlign = 'left';
    ctx.fillText(hoursText, padX, padY + row1H + rowGap);

    return {
      dataUrl: canvas.toDataURL('image/png'),
      widthMm,
      heightMm: totalHeightPx / (PX_PER_MM * SCALE)
    };
  } catch (err) {
    console.warn('Rental top strip canvas render skipped:', err);
    return null;
  }
};

const drawToolRentalTermsBox = (doc, { startY, pageHeight, pageWidth, dailyRate, deposit }) => {
  const termsImg = createToolRentalTermsImage(pageWidth - 34, { dailyRate, deposit });
  if (!termsImg) return startY;

  const boxHeight = termsImg.heightMm + 4;
  let y = startY;
  if (y + boxHeight > pageHeight - 48) {
    doc.addPage();
    y = 20;
  }

  doc.setFillColor(...THEME.light);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(15, y, pageWidth - 30, boxHeight, 2.5, 2.5, 'FD');
  doc.addImage(termsImg.dataUrl, 'PNG', 17, y + 2, termsImg.widthMm, termsImg.heightMm);
  return y + boxHeight;
};

const drawSpecialNotesBlock = (doc, { x, y, specialImg }) => {
  if (specialImg) {
    doc.addImage(specialImg.dataUrl, 'PNG', x, y, specialImg.widthMm, specialImg.heightMm);
    return specialImg.heightMm;
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Special Notes:', x + 1, y + 3);
  doc.text('1. Goods once sold will not be taken back or refunded.', x + 1, y + 7);
  doc.text('2. Items exchanged within 3 days with this bill only.', x + 1, y + 11);
  doc.text('3. Used or damaged items will not be exchanged.', x + 1, y + 15);
  return 17;
};

const drawRentalServiceDetailsBox = (doc, { startSummaryY, summaryEndY, leftBoxX, leftBoxWidth, entries, includeSalesNotes = false }) => {
  const valueOffsetX = 20;
  const preparedEntries = entries.map((entry) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const lines = entry.multiline
      ? doc.splitTextToSize(entry.value, leftBoxWidth - valueOffsetX - 5).slice(0, entry.maxLines || 4)
      : [entry.value];
    return { ...entry, lines };
  });

  const entriesHeight = preparedEntries.reduce(
    (sum, e) => sum + (e.multiline ? Math.max(4.5, e.lines.length * 4 + 0.8) : 4.5),
    0
  );

  const specialImg = includeSalesNotes ? createSpecialNotesImage(leftBoxWidth - 8) : null;
  const specialHeight = includeSalesNotes
    ? (specialImg ? specialImg.heightMm + (preparedEntries.length > 0 ? 4.5 : 1) : 12)
    : 10;
  const neededLeftHeight = 12 + entriesHeight + specialHeight + 3;
  const boxHeight = Math.max(summaryEndY - startSummaryY, neededLeftHeight, 38);

  doc.setFillColor(...THEME.light);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(leftBoxX, startSummaryY, leftBoxWidth, boxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...THEME.primary);
  doc.text('RENTAL & SERVICE DETAILS', leftBoxX + 4.5, startSummaryY + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...THEME.text);

  let noteY = startSummaryY + 12;
  preparedEntries.forEach((entry) => {
    doc.setFont('helvetica', 'bold');
    doc.text(entry.label, leftBoxX + 4.5, noteY);
    doc.setFont('helvetica', 'normal');
    const usedH = drawSmartPdfText(doc, entry.value, leftBoxX + valueOffsetX, noteY, {
      maxWidth: leftBoxWidth - valueOffsetX - 5,
      fontSize: 7.5
    });
    noteY += Math.max(4.5, usedH + 0.8);
  });

  if (includeSalesNotes) {
    if (specialImg && preparedEntries.length > 0) {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.line(leftBoxX + 4.5, noteY + 0.5, leftBoxX + leftBoxWidth - 4.5, noteY + 0.5);
      noteY += 3;
    }
    drawSpecialNotesBlock(doc, { x: leftBoxX + 4, y: noteY, specialImg });
  } else if (noteY <= startSummaryY + boxHeight - 8) {
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(100, 116, 139);
    doc.text('• Please verify tool condition & fuel before handover.', leftBoxX + 4.5, noteY + 1);
    doc.text('• Refer to Rental Terms & Conditions below.', leftBoxX + 4.5, noteY + 5.5);
  }

  return Math.max(summaryEndY, startSummaryY + boxHeight);
};

// Helper for positioning between tables
const safeGetY = (doc, fallback = 160) => {
  if (doc.lastAutoTable && doc.lastAutoTable.finalY) return doc.lastAutoTable.finalY;
  return fallback;
};

const drawInvoiceSignatures = (doc, { afterY, pageHeight, pageWidth }) => {
  let sigLineY = Math.max(afterY + 7, pageHeight - 44.5);
  if (sigLineY + 4.5 > pageHeight - 37.5) {
    doc.addPage();
    sigLineY = 34;
  }

  const lineWidth = 56;
  const leftX1 = 18;
  const leftX2 = leftX1 + lineWidth;
  const rightX2 = pageWidth - 18;
  const rightX1 = rightX2 - lineWidth;

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.line(leftX1, sigLineY, leftX2, sigLineY);
  doc.line(rightX1, sigLineY, rightX2, sigLineY);
  doc.setLineDashPattern([], 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...THEME.primary);
  doc.text('Cashier Signature', (leftX1 + leftX2) / 2, sigLineY + 4, { align: 'center' });
  doc.text('Customer Signature', (rightX1 + rightX2) / 2, sigLineY + 4, { align: 'center' });
};

const drawHeader = (doc, title, subtitle = 'OFFICIAL DOCUMENT', lineY = 52) => {
  const pageWidth = doc.internal.pageSize.width;
  doc.setDrawColor(...THEME.primary);
  doc.setLineWidth(0.6);
  doc.line(15, lineY, pageWidth - 15, lineY);

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...THEME.primary);
  doc.text(title.toUpperCase(), 15, lineY + 8);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle.toUpperCase(), pageWidth - 15, lineY + 8, { align: 'right' });
};

const drawFooter = (doc, settings = COMPANY_DETAILS, pageNumber = 1, totalPages = 1) => {
  const pageHeight = doc.internal.pageSize.height;
  const pageWidth = doc.internal.pageSize.width;
  const footerStart = pageHeight - 36;

  // Thin clean accent line across the full margin width (15 to 195)
  doc.setDrawColor(...THEME.primary);
  doc.setLineWidth(0.5);
  doc.line(15, footerStart, pageWidth - 15, footerStart);

  const textY = footerStart + 7;

  // Column 1: Hotline & Support (x = 15, width = 56)
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...THEME.primary);
  doc.text('HOTLINE & SUPPORT', 15, textY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...THEME.text);
  const rawPhones = (settings.phones && settings.phones.length > 0
    ? settings.phones
    : (settings.phone ? [settings.phone] : COMPANY_DETAILS.phones)
  ).filter(Boolean);
  const phoneLine1 = rawPhones.slice(0, 2).join('   |   ') || COMPANY_DETAILS.phones[0];
  const phoneLine2 = rawPhones.slice(2, 4).join('   |   ');
  const wrappedPhone1 = doc.splitTextToSize(phoneLine1, 58);
  doc.text(wrappedPhone1, 15, textY + 4.5, { lineHeightFactor: 1.15 });
  if (phoneLine2) {
    const nextPhoneY = textY + 4.5 + wrappedPhone1.length * 3.8;
    doc.text(doc.splitTextToSize(phoneLine2, 58), 15, nextPhoneY, { lineHeightFactor: 1.15 });
  }

  // Column 2: Email & Web (x = 77, width = 56)
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...THEME.primary);
  doc.text('EMAIL & INQUIRIES', 77, textY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...THEME.text);
  doc.text(settings.email || COMPANY_DETAILS.email, 77, textY + 4.5);
  doc.text(`Business Reg: ${settings.regNo || COMPANY_DETAILS.regNo}`, 77, textY + 8.5);

  // Column 3: Store Location (x = 139, width = 56)
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...THEME.primary);
  doc.text('STORE LOCATION', 139, textY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...THEME.text);
  const addr = doc.splitTextToSize(settings.address || COMPANY_DETAILS.address, 56);
  doc.text(addr, 139, textY + 4.5, { lineHeightFactor: 1.15 });

  // Bottom Sub-bar: Centered company credit & Page number
  const bottomY = pageHeight - 7;
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  const subBarAddress = settings.address || COMPANY_DETAILS.address;
  doc.text(`Computer Generated Invoice • ${settings.companyName || COMPANY_DETAILS.name}${subBarAddress ? ` • ${subBarAddress}` : ''}`, 15, bottomY);
  doc.text(`Page ${pageNumber} of ${totalPages}`, pageWidth - 15, bottomY, { align: 'right' });
};

const drawContactHeader = (doc, settings, pageWidth) => {
  const contactRight = pageWidth - 15;
  const rawPhones = (settings.phones && settings.phones.length > 0
    ? settings.phones
    : (settings.phone ? [settings.phone] : COMPANY_DETAILS.phones)
  ).filter(Boolean);
  
  // Format phones cleanly in pairs to prevent trailing pipes and awkward wrapping
  const phoneLine1 = rawPhones.slice(0, 2).join('   |   ') || COMPANY_DETAILS.phones[0];
  const phoneLine2 = rawPhones.slice(2, 4).join('   |   ');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...THEME.primary);
  doc.text('CONTACT & INQUIRIES', contactRight, 18, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...THEME.text);
  
  let lineY = 23.5;
  doc.text(phoneLine1, contactRight, lineY, { align: 'right' });
  lineY += 4.2;
  if (phoneLine2) {
    doc.text(phoneLine2, contactRight, lineY, { align: 'right' });
    lineY += 4.2;
  }
  doc.text(settings.email || COMPANY_DETAILS.email, contactRight, lineY, { align: 'right' });
  lineY += 4.2;
  const headerAddrLines = doc.splitTextToSize(
    settings.address || COMPANY_DETAILS.address,
    85
  );
  doc.text(headerAddrLines, contactRight, lineY, { align: 'right', lineHeightFactor: 1.15 });
  lineY += headerAddrLines.length * 4;
  if (settings.regNo || COMPANY_DETAILS.regNo) {
    doc.text(`Reg: ${settings.regNo || COMPANY_DETAILS.regNo}`, contactRight, lineY, { align: 'right' });
  }
};

const safeDate = (d) => {
    // Year/Month/Day format (YYYY/MM/DD) for all invoice & quotation PDFs
    return formatDateYMD(d, '----/--/--');
};

const getDynamicSettings = async () => {
  try {
    const res = await api.get('settings', { params: { _t: Date.now() } });
    return res.data;
  } catch (e) { console.warn('Settings fetch failed, using defaults'); }
  return COMPANY_DETAILS;
};

const finalizePdfOutput = (doc, fileName, mode = 'download') => {
  if (mode === 'print') {
    doc.autoPrint();
    const blobUrl = doc.output('bloburl');
    const win = window.open(blobUrl, '_blank');
    if (!win) {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.src = blobUrl;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        try {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
        } catch {
          doc.save(fileName);
        }
      };
    }
  } else {
    doc.save(fileName);
  }
};

const resolveInvoicePaperFormat = (settings, mode, options = {}) => {
  if (options.paperFormat) return options.paperFormat;
  const pref = settings?.invoicePaperFormat || 'dotmatrix_half';
  if (pref === 'dotmatrix_half') return 'dotmatrix_half';
  if (pref === 'print_half_download_a4') {
    return mode === 'print' ? 'dotmatrix_half' : 'a4';
  }
  return 'a4';
};

const DEFAULT_SALES_ADDRESS = 'No:23B/3, House Scheme, Avissawella';
const DEFAULT_SALES_PHONES = ['078 9435319', '077 2138344'];

const resolveShopAddressForInvoice = (settings = {}, { isSoldOnly = false, isMixed = false } = {}) => {
  const defaultAddr = settings.address || COMPANY_DETAILS.address;
  const rentAddr = (settings.toolRentAddress || defaultAddr || '').trim();
  const salesAddr = (settings.salesItemsAddress || DEFAULT_SALES_ADDRESS || '').trim();

  if (isSoldOnly) {
    return salesAddr || rentAddr || defaultAddr;
  }
  if (isMixed && salesAddr && rentAddr && salesAddr !== rentAddr) {
    return `Tool Rent: ${rentAddr} | Sales: ${salesAddr}`;
  }
  return rentAddr || salesAddr || defaultAddr;
};

const resolveShopPhonesForInvoice = (settings = {}, { isSoldOnly = false, isMixed = false } = {}) => {
  const fallbackPhones = (
    Array.isArray(settings.phones) && settings.phones.length > 0
      ? settings.phones
      : (settings.phone ? [settings.phone] : COMPANY_DETAILS.phones)
  ).map((p) => String(p || '').trim()).filter(Boolean);

  const rentPhones = (Array.isArray(settings.toolRentPhones) ? settings.toolRentPhones : [])
    .map((p) => String(p || '').trim()).filter(Boolean);
  const salesPhones = (Array.isArray(settings.salesItemsPhones) ? settings.salesItemsPhones : [])
    .map((p) => String(p || '').trim()).filter(Boolean);

  const resolvedRent = rentPhones.length > 0 ? rentPhones : fallbackPhones;
  const resolvedSales = salesPhones.length > 0 ? salesPhones : DEFAULT_SALES_PHONES;

  if (isSoldOnly) return resolvedSales;
  if (isMixed) return [...new Set([...resolvedRent, ...resolvedSales])];
  return resolvedRent;
};

const renderDotMatrixHalfInvoice = ({ invoice, settings, mode }) => {
  // 8.5" x 5.5" printable frame inside 9.5" x 5.5" midcut 2-ply tractor paper
  // Keep horizontal content <= 195.9mm (well inside Epson LQ-310 203.2mm max printable width)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [215.9, 139.7] });
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const marginX = 10;
  const contentW = pageWidth - marginX * 2; // 195.9mm
  const ink = [15, 23, 42];
  const muted = [51, 65, 85];

  const hasSoldItems = Array.isArray(invoice.soldItems) && invoice.soldItems.length > 0;
  const isSoldOnly =
    (!invoice.items || invoice.items.length === 0) &&
    (!invoice.accessories || invoice.accessories.length === 0) &&
    hasSoldItems;
  const isMixed = hasSoldItems && !isSoldOnly;
  const billAddress = resolveShopAddressForInvoice(settings, { isSoldOnly, isMixed });

  const rawPhones = resolveShopPhonesForInvoice(settings, { isSoldOnly, isMixed });
  const phoneDisplay = rawPhones.slice(0, 3).join(' | ') || COMPANY_DETAILS.phones[0];

  const storedUserName = typeof localStorage !== 'undefined' ? localStorage.getItem('raxwo_user_name') : '';
  const cashierName = (
    invoice.createdByName ||
    invoice.updatedByName ||
    (storedUserName && storedUserName !== 'null' ? storedUserName : '')
  ).trim();

  // Top Company & Invoice Header (white background, crisp black text for 2-ply carbon clarity)
  const companyTitle = (settings.companyName || COMPANY_DETAILS.name).toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...ink);
  doc.text(doc.splitTextToSize(companyTitle, 114).slice(0, 1), marginX, 8.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...muted);
  let leftHeaderY = 12.0;
  const addrLines = doc.splitTextToSize(billAddress, 114).slice(0, 2);
  doc.text(addrLines, marginX, leftHeaderY, { lineHeightFactor: 1.15 });
  leftHeaderY += addrLines.length * 3.3;

  const telEmailText = `Tel: ${phoneDisplay}  •  ${settings.email || COMPANY_DETAILS.email}`;
  const telEmailLines = doc.splitTextToSize(telEmailText, 114).slice(0, 2);
  doc.text(telEmailLines, marginX, leftHeaderY, { lineHeightFactor: 1.15 });
  leftHeaderY += telEmailLines.length * 3.3;

  const regText = settings.regNo || COMPANY_DETAILS.regNo;
  if (regText) {
    doc.text(`Reg: ${regText}`, marginX, leftHeaderY);
    leftHeaderY += 3.3;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...ink);
  doc.text(isSoldOnly ? 'SALES INVOICE' : 'TOOL RENTAL INVOICE', pageWidth - marginX, 8.2, { align: 'right' });

  doc.setFontSize(8.5);
  doc.text(
    `${invoice.invoiceNo || 'DRAFT'}${cashierName ? `  |  Cashier: ${cashierName}` : ''}`,
    pageWidth - marginX,
    12.2,
    { align: 'right', maxWidth: 78 }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...muted);
  doc.text(
    `Date: ${safeDate(invoice.date)}   |   Status: ${(invoice.status || 'DRAFT').toUpperCase()}`,
    pageWidth - marginX,
    15.8,
    { align: 'right' }
  );

  const headerLineY = Math.max(19.5, leftHeaderY - 0.5);
  doc.setDrawColor(...ink);
  doc.setLineWidth(0.35);
  doc.line(marginX, headerLineY, pageWidth - marginX, headerLineY);

  // Customer & Rental Period Row
  const invoiceDays = Number(invoice.totalDays || invoice.totalUnits || 1);
  const clientName = invoice.clientName || invoice.customerName || 'VALUED CUSTOMER';
  const clientPhone = invoice.clientPhone || invoice.customerPhone || '';
  const clientNic = invoice.clientNic || invoice.customerNic || '';
  const clientSummary = [clientName, clientNic ? `NIC: ${clientNic}` : '', clientPhone ? `Tel: ${clientPhone}` : '']
    .filter(Boolean)
    .join('  |  ');
  const periodText = isSoldOnly
    ? 'Direct Item Sale'
    : (invoice.pickupDate || invoice.returnDate)
      ? `Rental Period: ${safeDate(invoice.pickupDate)} - ${safeDate(invoice.returnDate)} (${invoiceDays} Days)`
      : `Rental Period: ${invoiceDays} Days`;

  const custY = headerLineY + 3.6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...ink);
  drawSmartPdfText(doc, `Customer: ${clientSummary}`, marginX, custY, { maxWidth: 112, fontSize: 7.5 });
  doc.setFont('helvetica', 'bold');
  doc.text(periodText, pageWidth - marginX, custY, { align: 'right' });

  let tableStartY = custY + 2.2;
  if (!isSoldOnly) {
    const stripImg = createRentalTopStripImage(contentW - 2, {
      pickupDate: invoice.pickupDate,
      actualReturnDate: invoice.actualReturnDate,
      compact: true
    });
    if (stripImg) {
      const stripY = custY + 1.8;
      const stripH = stripImg.heightMm + 1;
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.25);
      doc.rect(marginX, stripY, contentW, stripH);
      doc.addImage(stripImg.dataUrl, 'PNG', marginX + 1, stripY + 0.5, stripImg.widthMm, stripImg.heightMm);
      tableStartY = stripY + stripH + 2;
    }
  }

  // Items Table
  const itemsTableData = [];
  if (invoice.items && invoice.items.length > 0) {
    invoice.items.forEach((item, idx) => {
      const itemDays = Number(item.rentalDays || item.totalUnits || invoiceDays || 1);
      const itemQty = Number(item.quantity || 1);
      const itemRate = Number(item.dailyRate || item.ratePerUnit || 0);
      const lineTotal = itemRate * itemQty * itemDays;
      let toolInfo = item.toolNumber ? `#${item.toolNumber}` : 'Tool';
      if (item.model) toolInfo += ` - ${item.model}`;
      if (item.category && !item.model) toolInfo += ` (${item.category})`;
      if (item.returnStatus === 'Overdue' && (invoice.totalOverdueCharges > 0 || item.overdueCharges > 0)) {
        toolInfo += ' [OVERDUE]';
      }
      itemsTableData.push([
        idx + 1,
        toolInfo,
        Number(itemRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        itemQty,
        itemDays,
        Number(lineTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      ]);
    });
  } else if (
    invoice.toolNo &&
    !(invoice.accessories && invoice.accessories.length > 0) &&
    !(invoice.soldItems && invoice.soldItems.length > 0)
  ) {
    const quantity = Number(invoice.totalUnits || invoice.quantity || 1);
    const rate = Number(invoice.dailyRate || invoice.ratePerUnit || 0);
    const lineTotal = rate * quantity * invoiceDays;
    itemsTableData.push([
      1,
      `#${invoice.toolNo}${invoice.toolCategory ? ` - ${invoice.toolCategory}` : ''}`,
      Number(rate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      quantity,
      invoiceDays,
      Number(lineTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    ]);
  }

  (invoice.accessories || []).forEach((acc) => {
    const accQty = Number(acc.quantity || 1);
    const accPrice = Number(acc.price || 0);
    itemsTableData.push([
      itemsTableData.length + 1,
      `Acc: ${acc.number ? `[${acc.number}] ` : ''}${acc.name || 'Accessory'}`,
      Number(accPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      accQty,
      invoiceDays,
      Number(accPrice * accQty * invoiceDays).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    ]);
  });

  (invoice.soldItems || []).forEach((sold) => {
    const soldQty = Number(sold.quantity || 1);
    const soldPrice = Number(sold.price || 0);
    let soldName = sold.toolNumber ? `#${sold.toolNumber}` : 'Sold Item';
    if (sold.model) soldName += ` - ${sold.model}`;
    itemsTableData.push([
      itemsTableData.length + 1,
      `Sold: ${soldName}`,
      Number(soldPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      soldQty,
      '—',
      Number(soldPrice * soldQty).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    ]);
  });

  if (itemsTableData.length === 0) {
    itemsTableData.push(['-', 'No items recorded', '-', '-', '-', '0.00']);
  }

  const colWidths = { 0: 8, 1: 99.9, 2: 24, 3: 12, 4: 14, 5: 38 };
  const unicodeCols = buildUnicodeAutoTableSupport(itemsTableData, colWidths, { fontSizePt: 7.5 });

  autoTable(doc, {
    startY: tableStartY,
    head: [isSoldOnly
      ? ['#', 'ITEM DESCRIPTION', 'PRICE', 'QTY', 'DAYS', 'AMOUNT (LKR)']
      : ['#', 'ITEM / TOOL DESCRIPTION', 'RATE/DAY', 'QTY', 'DAYS', 'AMOUNT (LKR)']
    ],
    body: itemsTableData,
    theme: 'grid',
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: ink,
      fontSize: 7.3,
      fontStyle: 'bold',
      cellPadding: 1.5,
      lineColor: [30, 41, 59],
      lineWidth: 0.25
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: ink,
      cellPadding: 1.4,
      valign: 'middle',
      lineColor: [100, 116, 139],
      lineWidth: 0.2
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 'auto', halign: 'left' },
      2: { cellWidth: 24, halign: 'right' },
      3: { cellWidth: 12, halign: 'center' },
      4: { cellWidth: 14, halign: 'center' },
      5: { cellWidth: 38, halign: 'right', fontStyle: 'bold' }
    },
    margin: { left: marginX, right: marginX, bottom: 14 },
    didParseCell: unicodeCols.handleParseCell,
    didDrawCell: unicodeCols.handleDrawCell
  });

  const formatMoney = (value) => `LKR ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const serviceTotal = invoice.items && invoice.items.length > 0
    ? invoice.items.reduce((sum, it) => sum + ((Number(it.dailyRate || it.ratePerUnit || 0)) * Number(it.rentalDays || it.totalUnits || invoiceDays) * Number(it.quantity || 1)), 0)
    : (invoiceDays) * Number(invoice.dailyRate || invoice.ratePerUnit || 0) * Number(invoice.totalUnits || invoice.quantity || 1);
  const accTotal = (invoice.accessories || []).reduce((sum, a) => sum + (Number(a.price || 0) * Number(a.quantity || 1) * invoiceDays), 0);
  const soldTotal = (invoice.soldItems || []).reduce((sum, s) => sum + (Number(s.price || 0) * Number(s.quantity || 1)), 0);
  const subtotalItemsAndParts = serviceTotal + accTotal + soldTotal;
  const transportTotal = Number(invoice.transportCharge || 0) + Number(invoice.otherCharges || 0);
  const fuel = Number(invoice.fuelCharge || 0);
  const labour = Number(invoice.labourCharge || 0);
  const deposit = Number(invoice.securityDeposit || 0);
  const overdue = Number(invoice.totalOverdueCharges || 0);
  const discount = Number(invoice.discount || 0);
  const calculatedGrandTotal = Math.max(0, subtotalItemsAndParts + transportTotal + fuel + labour + overdue - discount);
  const grandTotal = Number(invoice.totalAmount != null && Math.abs(Number(invoice.totalAmount) - calculatedGrandTotal) < 1 ? invoice.totalAmount : calculatedGrandTotal);
  const advancePaid = Number(invoice.advancePayment || 0);
  const balanceDue = Number(invoice.balanceAmount != null ? invoice.balanceAmount : Math.max(0, grandTotal - advancePaid));

  const singleDailyRate =
    invoice.items && invoice.items.length === 1
      ? Number(invoice.items[0].dailyRate || invoice.items[0].ratePerUnit || 0)
      : !invoice.items || invoice.items.length === 0
        ? Number(invoice.dailyRate || invoice.ratePerUnit || 0)
        : 0;

  const leftColW = 117;
  const rightColX = marginX + leftColW + 4;
  const rightColW = contentW - leftColW - 4; // ~74.9mm

  const isMixedInvoice = hasSoldItems && !isSoldOnly;
  const salesNotesImg = hasSoldItems
    ? createSpecialNotesImage((isMixedInvoice ? rightColW : leftColW) - 2, { compact: true })
    : null;
  const rentalTermsImg = !isSoldOnly
    ? createToolRentalTermsImage(leftColW - 2, { dailyRate: singleDailyRate, deposit, compact: true })
    : null;
  const neededLeftH = isMixedInvoice
    ? (rentalTermsImg ? rentalTermsImg.heightMm + 1.5 : 0)
    : (salesNotesImg ? salesNotesImg.heightMm + 1.5 : 0) + (rentalTermsImg ? rentalTermsImg.heightMm + 1.5 : 0);
  const neededRightEstH = 29 + (isMixedInvoice && salesNotesImg ? salesNotesImg.heightMm + 2 : 0);

  let bottomStartY = safeGetY(doc, 60) + 2.5;
  const maxContentBottom = pageHeight - 13; // Reserve bottom 13mm for signatures
  if (bottomStartY + Math.max(neededLeftH, neededRightEstH) > maxContentBottom) {
    doc.addPage();
    bottomStartY = 8;
  }

  // Right Column: Totals Summary
  const summaryRows = [
    ['Subtotal', formatMoney(subtotalItemsAndParts)],
    ...(transportTotal > 0 ? [['Transport / Extra', formatMoney(transportTotal)]] : []),
    ...(fuel > 0 ? [['Fuel / Oil', formatMoney(fuel)]] : []),
    ...(labour > 0 ? [['Labour Charge', formatMoney(labour)]] : []),
    ...(deposit > 0 ? [['Deposit (Ref.)', formatMoney(deposit)]] : []),
    ...(overdue > 0 ? [['Overdue Charges', `+ ${formatMoney(overdue)}`]] : []),
    ...(discount > 0 ? [['Discount', `- ${formatMoney(discount)}`]] : []),
    ['GRAND TOTAL', formatMoney(grandTotal)],
    ['Advance Paid', formatMoney(advancePaid)],
    ['BALANCE DUE', formatMoney(balanceDue)]
  ];
  const grandIdx = summaryRows.findIndex((r) => r[0] === 'GRAND TOTAL');
  const balIdx = summaryRows.findIndex((r) => r[0] === 'BALANCE DUE');

  autoTable(doc, {
    startY: bottomStartY,
    margin: { left: rightColX, right: marginX },
    body: summaryRows,
    theme: 'grid',
    styles: {
      fontSize: 7.3,
      cellPadding: 1.3,
      textColor: ink,
      fillColor: [255, 255, 255],
      lineColor: [100, 116, 139],
      lineWidth: 0.2
    },
    columnStyles: {
      0: { cellWidth: rightColW * 0.52, halign: 'left' },
      1: { cellWidth: rightColW * 0.48, halign: 'right' }
    },
    didParseCell: (data) => {
      if (data.row.index === grandIdx || data.row.index === balIdx) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize = 7.8;
      } else if (data.column.index === 1) {
        data.cell.styles.fontStyle = 'bold';
      }
    }
  });

  const sumEndY = safeGetY(doc, bottomStartY + 22) + 2.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...ink);
  doc.text('AMOUNT IN WORDS:', rightColX, sumEndY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  const wordsLines = doc.splitTextToSize(amountToWords(grandTotal), rightColW).slice(0, 2);
  doc.text(wordsLines, rightColX, sumEndY + 3.0);

  if (isMixedInvoice && salesNotesImg) {
    let notesY = sumEndY + 3.0 + wordsLines.length * 2.8 + 1.5;
    if (notesY + salesNotesImg.heightMm + 1 > maxContentBottom) {
      doc.addPage();
      notesY = 8;
    }
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.2);
    doc.rect(rightColX, notesY, rightColW, salesNotesImg.heightMm + 1);
    doc.addImage(salesNotesImg.dataUrl, 'PNG', rightColX + 1, notesY + 0.5, salesNotesImg.widthMm, salesNotesImg.heightMm);
  }

  // Left Column: Rental Terms (or Sales Notes for Sales-only)
  let leftY = bottomStartY;
  if (!isMixedInvoice && salesNotesImg) {
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.2);
    doc.rect(marginX, leftY, leftColW, salesNotesImg.heightMm + 1);
    doc.addImage(salesNotesImg.dataUrl, 'PNG', marginX + 1, leftY + 0.5, salesNotesImg.widthMm, salesNotesImg.heightMm);
    leftY += salesNotesImg.heightMm + 2;
  }
  if (rentalTermsImg) {
    if (leftY + rentalTermsImg.heightMm > maxContentBottom) {
      doc.addPage();
      leftY = 8;
    }
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.2);
    doc.rect(marginX, leftY, leftColW, rentalTermsImg.heightMm + 1);
    doc.addImage(rentalTermsImg.dataUrl, 'PNG', marginX + 1, leftY + 0.5, rentalTermsImg.widthMm, rentalTermsImg.heightMm);
  }

  // Bottom Signature Bar on last page (Cashier left, Customer right)
  const totalPages = doc.internal.getNumberOfPages();
  doc.setPage(totalPages);
  const sigY = pageHeight - 8.8;
  const sigW = 54;
  doc.setDrawColor(...ink);
  doc.setLineWidth(0.3);
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.line(marginX + 2, sigY, marginX + 2 + sigW, sigY);
  doc.line(pageWidth - marginX - 2 - sigW, sigY, pageWidth - marginX - 2, sigY);
  doc.setLineDashPattern([], 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...ink);
  doc.text('Cashier Signature', marginX + 2 + sigW / 2, sigY + 3.6, { align: 'center' });
  doc.text('Customer Signature', pageWidth - marginX - 2 - sigW / 2, sigY + 3.6, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(...muted);
  doc.text(`Page ${totalPages} of ${totalPages} • ${companyTitle}`, pageWidth / 2, sigY + 3.6, { align: 'center', maxWidth: 72 });

  finalizePdfOutput(doc, `Invoice_${invoice.invoiceNo || 'New'}.pdf`, mode);
};

export const generateInvoicePDF = async (invoice, mode = 'download', options = {}) => {
  const settings = await getDynamicSettings();

  try {
    const paperFormat = resolveInvoicePaperFormat(settings, mode, options);
    if (paperFormat === 'dotmatrix_half') {
      renderDotMatrixHalfInvoice({ invoice, settings, mode });
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.width;

    // Clean typographic brand header (no company logo on invoices)
    doc.setFillColor(...THEME.primary);
    doc.rect(0, 0, pageWidth, 3.2, 'F');

    const companyTitle = (settings.companyName || COMPANY_DETAILS.name).toUpperCase();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    const titleLines = doc.splitTextToSize(companyTitle, 98).slice(0, 2);
    const blockHeight = Math.max(16, titleLines.length * 6 + 6);

    doc.setFillColor(...THEME.primary);
    doc.roundedRect(15, 15.5, 2.4, blockHeight, 0.8, 0.8, 'F');

    doc.setTextColor(...THEME.primary);
    doc.text(titleLines, 20.5, 21, { lineHeightFactor: 1.15 });

    const taglineY = 21 + titleLines.length * 6 + 1;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Industrial Machinery, Tools & Equipment Rental', 20.5, taglineY);

    const hasSoldItems = Array.isArray(invoice.soldItems) && invoice.soldItems.length > 0;
    const isSoldOnly =
      (!invoice.items || invoice.items.length === 0) &&
      (!invoice.accessories || invoice.accessories.length === 0) &&
      hasSoldItems;
    const isMixed = hasSoldItems && !isSoldOnly;
    const billAddress = resolveShopAddressForInvoice(settings, { isSoldOnly, isMixed });
    const billPhones = resolveShopPhonesForInvoice(settings, { isSoldOnly, isMixed });
    const effectiveSettings = { ...settings, address: billAddress, phones: billPhones };

    drawContactHeader(doc, effectiveSettings, pageWidth);
    drawHeader(doc, isSoldOnly ? 'Sales Invoice' : 'Tool Rental Invoice', 'Official Receipt & Tax Invoice', 47);

    // Invoice metadata and customer details: 2 equal-width cards
    const cardWidth = (pageWidth - 30 - 6) / 2; // 87mm
    const cardHeight = 26;
    const cardY = 58.5;

    doc.setFillColor(...THEME.light);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(15, cardY, cardWidth, cardHeight, 2.5, 2.5, 'FD');
    doc.roundedRect(15 + cardWidth + 6, cardY, cardWidth, cardHeight, 2.5, 2.5, 'FD');

    // Left Card: Invoice Details
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...THEME.primary);
    doc.text('INVOICE DETAILS', 20, cardY + 6.5);

    doc.setFontSize(9.5);
    doc.setTextColor(...THEME.text);
    doc.text(invoice.invoiceNo || 'DRAFT', 20, cardY + 12.5);

    const storedUserName = typeof localStorage !== 'undefined' ? localStorage.getItem('raxwo_user_name') : '';
    const cashierName = (
      invoice.createdByName ||
      invoice.updatedByName ||
      (storedUserName && storedUserName !== 'null' ? storedUserName : '')
    ).trim();

    if (cashierName) {
      const cashierText = `Cashier: ${cashierName}`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...THEME.primary);
      doc.text(cashierText, 15 + cardWidth - 5, cardY + 12.5, { align: 'right', maxWidth: 48 });
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(`Date: ${safeDate(invoice.date)}     Status: ${(invoice.status || 'DRAFT').toUpperCase()}`, 20, cardY + 17.5);
    
    const invoiceDays = Number(invoice.totalDays || invoice.totalUnits || 1);
    const periodText = isSoldOnly
      ? 'Type: Direct Item Sale (No Rental Days)'
      : (invoice.pickupDate || invoice.returnDate)
        ? `Rental Period: ${safeDate(invoice.pickupDate)} - ${safeDate(invoice.returnDate)} (${invoiceDays} Days)`
        : `Rental Duration: ${invoiceDays} Days`;
    doc.text(periodText, 20, cardY + 22.5);

    // Right Card: Customer Information
    const rightCardX = 15 + cardWidth + 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...THEME.primary);
    doc.text('CUSTOMER (BILL TO)', rightCardX + 5, cardY + 6.5);

    doc.setFontSize(9.5);
    doc.setTextColor(...THEME.text);
    drawSmartPdfText(
      doc,
      invoice.clientName || invoice.customerName || 'VALUED CUSTOMER',
      rightCardX + 5,
      cardY + 12.5,
      { maxWidth: cardWidth - 10, fontSize: 9.5, fontWeight: 'bold' }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const clientContact = [
      invoice.clientPhone || invoice.customerPhone,
      invoice.clientNic ? `NIC: ${invoice.clientNic}` : (invoice.customerNic ? `NIC: ${invoice.customerNic}` : (invoice.toolNo ? `Tool: ${invoice.toolNo}` : ''))
    ].filter(Boolean).join('   |   ');
    drawSmartPdfText(doc, clientContact || 'No contact specified', rightCardX + 5, cardY + 17.5, {
      maxWidth: cardWidth - 10,
      fontSize: 7.5
    });
    drawSmartPdfText(
      doc,
      invoice.clientAddress || invoice.customerAddress || 'Customer Site / Standard Handover',
      rightCardX + 5,
      cardY + 22.5,
      { maxWidth: cardWidth - 10, fontSize: 7.5 }
    );

    let tableStartY = cardY + cardHeight + 4.5;
    if (!isSoldOnly) {
      const stripImg = createRentalTopStripImage(pageWidth - 32, {
        pickupDate: invoice.pickupDate,
        actualReturnDate: invoice.actualReturnDate
      });
      if (stripImg) {
        const stripY = cardY + cardHeight + 3;
        const stripBoxH = stripImg.heightMm + 1.5;
        doc.setFillColor(...THEME.light);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.3);
        doc.roundedRect(15, stripY, pageWidth - 30, stripBoxH, 2, 2, 'FD');
        doc.addImage(stripImg.dataUrl, 'PNG', 16, stripY + 0.75, stripImg.widthMm, stripImg.heightMm);
        tableStartY = stripY + stripBoxH + 3.5;
      }
    }

    const formatMoney = (value) => `LKR ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const itemsTableData = [];

    // Populate Itemized Tools
    if (invoice.items && invoice.items.length > 0) {
      invoice.items.forEach((item, idx) => {
        const itemQty = Number(item.quantity || 1);
        const itemDays = Number(item.rentalDays || invoice.totalDays || invoiceDays);
        const itemRate = Number(item.dailyRate || item.ratePerUnit || 0);
        const lineTotal = itemRate * itemQty * itemDays;

        let toolInfo = item.toolNumber ? `Tool #${item.toolNumber}` : `Tool ${idx + 1}`;
        if (item.model) toolInfo += ` - ${item.model}`;
        if (item.category && !item.model) toolInfo += ` (${item.category})`;
        if (item.returnStatus === 'Overdue' && (invoice.totalOverdueCharges > 0 || item.overdueCharges > 0)) {
          toolInfo += ' [OVERDUE]';
        }

        const subDetail = item.category && item.model ? `Category: ${item.category}` : '';

        itemsTableData.push([
          idx + 1,
          subDetail ? `${toolInfo}\n${subDetail}` : toolInfo,
          Number(itemRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          itemQty,
          itemDays,
          Number(lineTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        ]);
      });
    } else if (
      invoice.toolNo &&
      !(invoice.accessories && invoice.accessories.length > 0) &&
      !(invoice.soldItems && invoice.soldItems.length > 0)
    ) {
      // Legacy single-tool support
      const quantity = Number(invoice.totalUnits || invoice.quantity || 1);
      const rate = Number(invoice.dailyRate || invoice.ratePerUnit || 0);
      const lineTotal = rate * quantity * invoiceDays;
      let toolInfo = `Tool #${invoice.toolNo}`;
      if (invoice.toolCategory) toolInfo += ` - ${invoice.toolCategory}`;

      itemsTableData.push([
        1,
        toolInfo,
        Number(rate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        quantity,
        invoiceDays,
        Number(lineTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      ]);
    }

    // Populate Accessories / Parts
    if (invoice.accessories && invoice.accessories.length > 0) {
      invoice.accessories.forEach((acc) => {
        const accQty = Number(acc.quantity || 1);
        const accPrice = Number(acc.price || 0);
        const accAmount = accPrice * accQty * invoiceDays;
        let accName = acc.name || 'Accessory';
        if (acc.number) accName = `[${acc.number}] ${accName}`;

        itemsTableData.push([
          itemsTableData.length + 1,
          `Accessory: ${accName}`,
          Number(accPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          accQty,
          invoiceDays,
          Number(accAmount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        ]);
      });
    }

    // Populate Sold Items (tools purchased outright — one-time, no per-day multiplier)
    if (invoice.soldItems && invoice.soldItems.length > 0) {
      invoice.soldItems.forEach((sold) => {
        const soldQty = Number(sold.quantity || 1);
        const soldPrice = Number(sold.price || 0);
        const soldAmount = soldPrice * soldQty;
        let soldName = sold.toolNumber ? `Tool #${sold.toolNumber}` : 'Sold Tool';
        if (sold.model) soldName += ` - ${sold.model}`;

        itemsTableData.push([
          itemsTableData.length + 1,
          `Sold: ${soldName}`,
          Number(soldPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          soldQty,
          '—',
          Number(soldAmount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        ]);
      });
    }

    if (itemsTableData.length === 0) {
      itemsTableData.push(['-', 'No rental items recorded', '-', '-', '-', '0.00']);
    }

    const invoiceUnicodeCols = buildUnicodeAutoTableSupport(
      itemsTableData,
      { 0: 10, 1: 76, 2: 26, 3: 14, 4: 18, 5: 36 },
      { fontSizePt: 8 }
    );

    // Render Main Items Table
    autoTable(doc, {
      startY: tableStartY,
      head: [isSoldOnly
        ? ['#', 'ITEM DESCRIPTION', 'UNIT PRICE', 'QTY', 'DAYS', 'AMOUNT (LKR)']
        : ['#', 'ITEM / TOOL DESCRIPTION', 'RATE / DAY', 'QTY', 'DAYS', 'AMOUNT (LKR)']
      ],
      body: itemsTableData,
      theme: 'grid',
      headStyles: {
        fillColor: THEME.primary,
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
        cellPadding: 2.8
      },
      bodyStyles: {
        fontSize: 8,
        textColor: THEME.text,
        cellPadding: 2.4,
        valign: 'middle'
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 'auto', halign: 'left' },
        2: { cellWidth: 26, halign: 'right' },
        3: { cellWidth: 14, halign: 'center' },
        4: { cellWidth: 18, halign: 'center' },
        5: { cellWidth: 36, halign: 'right', fontStyle: 'bold' }
      },
      margin: { left: 15, right: 15, bottom: 44 },
      didParseCell: invoiceUnicodeCols.handleParseCell,
      didDrawCell: invoiceUnicodeCols.handleDrawCell
    });

    // Summary Calculations
    const serviceTotal = invoice.items && invoice.items.length > 0
      ? invoice.items.reduce((sum, it) => sum + ((Number(it.dailyRate || it.ratePerUnit || 0)) * Number(it.rentalDays || it.totalUnits || invoiceDays) * Number(it.quantity || 1)), 0)
      : (invoiceDays) * Number(invoice.dailyRate || invoice.ratePerUnit || 0) * Number(invoice.totalUnits || invoice.quantity || 1);
        
    const accTotal = (invoice.accessories || []).reduce((sum, a) => sum + (Number(a.price || 0) * Number(a.quantity || 1) * invoiceDays), 0);
    const soldTotal = (invoice.soldItems || []).reduce((sum, s) => sum + (Number(s.price || 0) * Number(s.quantity || 1)), 0);
    const subtotalItemsAndParts = serviceTotal + accTotal + soldTotal;

    const transportTotal = Number(invoice.transportCharge || 0) + Number(invoice.otherCharges || 0);
    const fuel = Number(invoice.fuelCharge || 0);
    const labour = Number(invoice.labourCharge || 0);
    const deposit = Number(invoice.securityDeposit || 0);
    const overdue = Number(invoice.totalOverdueCharges || 0);
    const discount = Number(invoice.discount || 0);
    const calculatedGrandTotal = Math.max(0, subtotalItemsAndParts + transportTotal + fuel + labour + overdue - discount);
    const grandTotal = Number(invoice.totalAmount != null && Math.abs(Number(invoice.totalAmount) - calculatedGrandTotal) < 1 ? invoice.totalAmount : calculatedGrandTotal);
    const advancePaid = Number(invoice.advancePayment || 0);
    const balanceDue = Number(invoice.balanceAmount != null ? invoice.balanceAmount : Math.max(0, grandTotal - advancePaid));

    const pageHeight = doc.internal.pageSize.height;
    let currentY = safeGetY(doc, 140);

    // Prevent footer collision: Add page if not enough vertical space for summary
    if (currentY > pageHeight - 110) {
      doc.addPage();
      currentY = 20;
    }

    const startSummaryY = currentY + 3;
    const leftBoxX = 15;
    const leftBoxWidth = 86;
    const summaryBoxX = 107;

    // Financial Summary Rows
    const summaryRows = [
      ['Subtotal (Tools & Parts)', formatMoney(subtotalItemsAndParts)],
      ...(transportTotal > 0 ? [['Transport & Delivery', formatMoney(transportTotal)]] : []),
      ...(fuel > 0 ? [[`Fuel / Oil (${invoice.fuelType || 'Fuel'})`, formatMoney(fuel)]] : []),
      ...(labour > 0 ? [[`Labour / Operator (${invoice.operatorName || 'Labour'})`, formatMoney(labour)]] : []),
      ...(deposit > 0 ? [['Security Deposit (Refundable)', formatMoney(deposit)]] : []),
      ...(overdue > 0 ? [['Late Return Charges', `+ ${formatMoney(overdue)}`]] : []),
      ...(discount > 0 ? [['Discount Given', `- ${formatMoney(discount)}`]] : []),
      ['GRAND TOTAL', formatMoney(grandTotal)],
      ['Advance Payment', formatMoney(advancePaid)],
      ['BALANCE DUE', formatMoney(balanceDue)]
    ];

    const grandTotalIdx = summaryRows.findIndex(r => r[0] === 'GRAND TOTAL');
    const balanceDueIdx = summaryRows.findIndex(r => r[0] === 'BALANCE DUE');

    autoTable(doc, {
      startY: startSummaryY,
      margin: { left: summaryBoxX, right: 15 },
      body: summaryRows,
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 2.2,
        textColor: THEME.text,
        lineColor: [226, 232, 240],
        lineWidth: 0.1
      },
      columnStyles: {
        0: { cellWidth: 48, halign: 'left' },
        1: { cellWidth: 40, halign: 'right' }
      },
      didParseCell: (data) => {
        if (data.row.index === grandTotalIdx) {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = 8.5;
          data.cell.styles.textColor = THEME.primary;
          data.cell.styles.lineWidth = { top: 0.3, bottom: 0.3 };
          data.cell.styles.lineColor = [203, 213, 225];
        } else if (data.row.index === balanceDueIdx) {
          data.cell.styles.fillColor = [254, 243, 199];
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = 9;
          data.cell.styles.textColor = THEME.secondary;
        } else {
          if (data.column.index === 1) {
            data.cell.styles.fontStyle = 'bold';
          }
        }
      }
    });

    const summaryEndY = safeGetY(doc, startSummaryY + 45);

    const isAutoGeneratedSummary = typeof invoice.jobDescription === 'string' &&
      invoice.jobDescription.startsWith('Rental:') &&
      invoice.jobDescription.includes('Tools:');
    const cleanNotes = isAutoGeneratedSummary ? '' : (invoice.jobDescription || invoice.notes || '');

    const detailEntries = [
      ...(invoice.fuelType && fuel > 0 ? [{ label: 'Fuel / Oil:', value: `${invoice.fuelType} supplied with machine` }] : []),
      ...(invoice.operatorName && labour > 0 ? [{ label: 'Labour:', value: `Assigned: ${invoice.operatorName}` }] : []),
      ...(deposit > 0 ? [{ label: 'Deposit:', value: 'Refundable upon item return inspection' }] : []),
      ...(cleanNotes ? [{ label: 'Notes:', value: cleanNotes, multiline: true, maxLines: 3 }] : [])
    ];

    let contentEndY = startSummaryY;

    if (isSoldOnly) {
      const sectionBottomY = drawRentalServiceDetailsBox(doc, {
        startSummaryY,
        summaryEndY,
        leftBoxX,
        leftBoxWidth,
        entries: detailEntries,
        includeSalesNotes: true
      });

      // Amount in Words
      const wordsY = Math.min(sectionBottomY + 6, pageHeight - 54);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...THEME.primary);
      doc.text('AMOUNT IN WORDS:', 15, wordsY);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...THEME.text);
      const wordsLines = doc.splitTextToSize(amountToWords(grandTotal), pageWidth - 30);
      doc.text(wordsLines, 15, wordsY + 4.5);
      contentEndY = wordsY + 4.5 + wordsLines.length * 4;
    } else {
      // Tool Rental Invoice: no RENTAL & SERVICE DETAILS box — show Amount in Words cleanly on left beside summary
      let leftY = startSummaryY + 3;
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...THEME.primary);
      doc.text('AMOUNT IN WORDS:', leftBoxX, leftY);
      leftY += 4.5;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...THEME.text);
      const leftWordsLines = doc.splitTextToSize(amountToWords(grandTotal), leftBoxWidth);
      doc.text(leftWordsLines, leftBoxX, leftY);
      leftY += leftWordsLines.length * 4 + 4;

      if (detailEntries.length > 0) {
        doc.setFontSize(7.5);
        detailEntries.forEach((entry) => {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(...THEME.primary);
          doc.text(entry.label, leftBoxX, leftY);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(...THEME.text);
          const usedH = drawSmartPdfText(doc, entry.value, leftBoxX + 18, leftY, {
            maxWidth: leftBoxWidth - 20,
            fontSize: 7.5
          });
          leftY += Math.max(4.5, usedH + 1.5);
        });
      }

      let addedSalesNotesPage = false;
      if (hasSoldItems) {
        const specialImg = createSpecialNotesImage(leftBoxWidth - 6);
        const notesHeight = (specialImg ? specialImg.heightMm : 17) + 3;
        let boxY = leftY + 1;
        let boxX = leftBoxX;
        let boxWidth = leftBoxWidth;
        let imgToDraw = specialImg;

        if (boxY + notesHeight > pageHeight - 44) {
          doc.addPage();
          addedSalesNotesPage = true;
          boxY = 20;
          boxWidth = pageWidth - 30;
          imgToDraw = createSpecialNotesImage(boxWidth - 6);
        }

        const finalHeight = (imgToDraw ? imgToDraw.heightMm : 17) + 3;
        doc.setFillColor(...THEME.light);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.3);
        doc.roundedRect(boxX, boxY, boxWidth, finalHeight, 2, 2, 'FD');
        drawSpecialNotesBlock(doc, { x: boxX + 3, y: boxY + 1.5, specialImg: imgToDraw });
        leftY = boxY + finalHeight;
      }

      const singleDailyRate =
        invoice.items && invoice.items.length === 1
          ? Number(invoice.items[0].dailyRate || invoice.items[0].ratePerUnit || 0)
          : !invoice.items || invoice.items.length === 0
            ? Number(invoice.dailyRate || invoice.ratePerUnit || 0)
            : 0;

      const termsStartY = (addedSalesNotesPage ? leftY : Math.max(summaryEndY, leftY)) + 3;
      contentEndY = drawToolRentalTermsBox(doc, {
        startY: termsStartY,
        pageHeight,
        pageWidth,
        dailyRate: singleDailyRate,
        deposit
      });
    }

    drawInvoiceSignatures(doc, { afterY: contentEndY, pageHeight, pageWidth });

    // Multi-page balanced footer on every page
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      drawFooter(doc, effectiveSettings, i, totalPages);
    }
    finalizePdfOutput(doc, `Invoice_${invoice.invoiceNo || 'New'}.pdf`, mode);
  } catch (error) {
    console.error('PDF generation error:', error);
    toast.error('PDF download failed: ' + error.message);
  }
};

export const generateQuotationPDF = async (quote, mode = 'download') => {
  const settings = await getDynamicSettings();
  const activeLogo = settings.logo || logoUrl;
  try {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.width;

    try {
      const img = new Image();
      img.crossOrigin = 'Anonymous';
      img.src = activeLogo;
      await new Promise((resolve) => {
        img.onload = resolve;
        img.onerror = () => {
          if (activeLogo !== logoUrl) {
            img.src = logoUrl;
            img.onload = resolve;
            img.onerror = resolve;
          } else {
            resolve();
          }
        };
      });

      if (img.width && img.height) {
        const maxW = 36;
        const maxH = 32;
        const ratio = img.width / img.height;
        let pdfW = maxW;
        let pdfH = maxH;
        if (ratio >= maxW / maxH) {
          pdfW = maxW;
          pdfH = maxW / ratio;
        } else {
          pdfH = maxH;
          pdfW = maxH * ratio;
        }

        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL('image/png');
        doc.addImage(dataUrl, 'PNG', 15, 12, pdfW, pdfH, undefined, 'FAST');
      }
    } catch (e) {
      console.warn("Logo skipped or format invalid", e);
    }

    drawContactHeader(doc, settings, pageWidth);

    drawHeader(doc, 'Service Quotation', 'Official Proposal & Cost Estimate');

    // Quotation metadata and customer details: 2 equal-width cards
    const cardWidth = (pageWidth - 30 - 6) / 2;
    const cardHeight = 28;
    const cardY = 64;

    doc.setFillColor(...THEME.light);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(15, cardY, cardWidth, cardHeight, 2.5, 2.5, 'FD');
    doc.roundedRect(15 + cardWidth + 6, cardY, cardWidth, cardHeight, 2.5, 2.5, 'FD');

    // Left Card: Quotation Details
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...THEME.primary);
    doc.text('QUOTATION DETAILS', 20, cardY + 7);

    doc.setFontSize(9.5);
    doc.setTextColor(...THEME.text);
    doc.text(quote.quotationNo || 'DRAFT', 20, cardY + 13.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(`Date: ${safeDate(quote.date)}     Status: ${(quote.status || 'DRAFT').toUpperCase()}`, 20, cardY + 19);
    doc.text(`Validity Period: ${quote.validityDays || 30} Days`, 20, cardY + 24.5);

    // Right Card: Customer Information
    const rightCardX = 15 + cardWidth + 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...THEME.primary);
    doc.text('CUSTOMER (BILL TO)', rightCardX + 5, cardY + 7);

    doc.setFontSize(9.5);
    doc.setTextColor(...THEME.text);
    drawSmartPdfText(
      doc,
      quote.clientName || 'PROSPECTIVE CUSTOMER',
      rightCardX + 5,
      cardY + 13.5,
      { maxWidth: cardWidth - 10, fontSize: 9.5, fontWeight: 'bold' }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const clientContact = [
      quote.clientPhone,
      quote.clientNic ? `NIC: ${quote.clientNic}` : ''
    ].filter(Boolean).join('   |   ');
    drawSmartPdfText(doc, clientContact || 'No contact specified', rightCardX + 5, cardY + 19, {
      maxWidth: cardWidth - 10,
      fontSize: 7.5
    });
    drawSmartPdfText(
      doc,
      quote.clientAddress || 'Customer Site / Standard Handover',
      rightCardX + 5,
      cardY + 24.5,
      { maxWidth: cardWidth - 10, fontSize: 7.5 }
    );

    const formatMoney = (value) => `LKR ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const itemsTableData = [];

    // Populate Itemized Tools
    const defaultDays = quote.items?.[0]?.days || 1;
    if (Array.isArray(quote.items) && quote.items.length > 0) {
      quote.items.forEach((item, idx) => {
        const itemQty = Number(item.quantity || 1);
        const itemDays = Number(item.days || item.rentalDays || defaultDays);
        const itemRate = Number(item.dailyRate || 0);
        const lineTotal = item.lineTotal != null && item.lineTotal > 0
          ? Number(item.lineTotal)
          : itemRate * itemQty * itemDays;

        let toolInfo = item.toolNumber ? `Tool #${item.toolNumber}` : `Tool ${idx + 1}`;
        if (item.model) toolInfo += ` - ${item.model}`;
        if (item.category && !item.model) toolInfo += ` (${item.category})`;

        const subDetail = item.category && item.model ? `Category: ${item.category}` : '';

        itemsTableData.push([
          idx + 1,
          subDetail ? `${toolInfo}\n${subDetail}` : toolInfo,
          Number(itemRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          itemQty,
          itemDays,
          Number(lineTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        ]);
      });
    } else if (quote.toolNo) {
      const quantity = 1;
      const rate = Number(quote.mandatoryCharge || 0);
      const lineTotal = rate * quantity * 1;
      let toolInfo = `Tool #${quote.toolNo}`;
      if (quote.toolCategory) toolInfo += ` - ${quote.toolCategory}`;

      itemsTableData.push([
        1,
        toolInfo,
        Number(rate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        quantity,
        1,
        Number(lineTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      ]);
    }

    // Populate Accessories / Parts
    if (Array.isArray(quote.accessories) && quote.accessories.length > 0) {
      quote.accessories.forEach((acc) => {
        const accQty = Number(acc.quantity || 1);
        const accPrice = Number(acc.price || 0);
        const accAmount = accPrice * accQty * defaultDays;
        let accName = acc.name || 'Accessory';
        if (acc.number) accName = `[${acc.number}] ${accName}`;

        itemsTableData.push([
          itemsTableData.length + 1,
          `Accessory: ${accName}`,
          Number(accPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          accQty,
          defaultDays,
          Number(accAmount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        ]);
      });
    }

    if (itemsTableData.length === 0) {
      itemsTableData.push(['-', 'No rental items recorded', '-', '-', '-', '0.00']);
    }

    const quoteUnicodeCols = buildUnicodeAutoTableSupport(
      itemsTableData,
      { 0: 10, 1: 76, 2: 26, 3: 14, 4: 18, 5: 36 },
      { fontSizePt: 8 }
    );

    // Render Main Items Table
    autoTable(doc, {
      startY: cardY + cardHeight + 6,
      head: [['#', 'ITEM / TOOL DESCRIPTION', 'RATE / DAY', 'QTY', 'DAYS', 'AMOUNT (LKR)']],
      body: itemsTableData,
      theme: 'grid',
      headStyles: {
        fillColor: THEME.primary,
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
        cellPadding: 3.2
      },
      bodyStyles: {
        fontSize: 8,
        textColor: THEME.text,
        cellPadding: 2.8,
        valign: 'middle'
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 'auto', halign: 'left' },
        2: { cellWidth: 26, halign: 'right' },
        3: { cellWidth: 14, halign: 'center' },
        4: { cellWidth: 18, halign: 'center' },
        5: { cellWidth: 36, halign: 'right', fontStyle: 'bold' }
      },
      margin: { left: 15, right: 15, bottom: 44 },
      didParseCell: quoteUnicodeCols.handleParseCell,
      didDrawCell: quoteUnicodeCols.handleDrawCell
    });

    // Summary Calculations
    const serviceTotal = Array.isArray(quote.items) && quote.items.length > 0
      ? quote.items.reduce((sum, it) => {
          const lTot = Number(it.lineTotal);
          return sum + (!isNaN(lTot) && lTot > 0 ? lTot : Number(it.dailyRate || 0) * Number(it.quantity || 1) * Number(it.days || 1));
        }, 0)
      : Number(quote.mandatoryCharge || 0);

    const accTotal = (quote.accessories || []).reduce(
      (sum, a) => sum + (Number(a.price || 0) * Number(a.quantity || 1) * defaultDays),
      0
    );
    const subtotalItemsAndParts = serviceTotal + accTotal;

    const transportTotal = Number(quote.transportCharge || 0);
    const fuel = Number(quote.fuelCharge || 0);
    const labour = Number(quote.labourCharge || 0);
    const otherCharges = Number(quote.otherCharges || 0);
    const deposit = Number(quote.refundableDeposit || 0);
    const discount = Number(quote.discount || 0);
    const grandTotal = Number(quote.estimatedTotal != null ? quote.estimatedTotal : Math.max(0, subtotalItemsAndParts + transportTotal + fuel + labour + otherCharges - discount));

    const pageHeight = doc.internal.pageSize.height;
    let currentY = safeGetY(doc, 140);

    // Prevent footer collision: Add page if not enough vertical space for summary
    if (currentY > pageHeight - 110) {
      doc.addPage();
      currentY = 20;
    }

    const startSummaryY = currentY + 3;
    const leftBoxX = 15;
    const leftBoxWidth = 86;
    const summaryBoxX = 107;

    // Financial Summary Rows
    const summaryRows = [
      ['Subtotal (Tools & Parts)', formatMoney(subtotalItemsAndParts)],
      ...(transportTotal > 0 ? [['Transport & Delivery', formatMoney(transportTotal)]] : []),
      ...(fuel > 0 ? [[`Fuel / Oil (${quote.fuelType || 'Fuel'})`, formatMoney(fuel)]] : []),
      ...(labour > 0 ? [[`Labour / Operator (${quote.operatorName || 'Labour'})`, formatMoney(labour)]] : []),
      ...(otherCharges > 0 ? [['Other / Mandatory Charges', formatMoney(otherCharges)]] : []),
      ...(deposit > 0 ? [['Security Deposit (Refundable)', formatMoney(deposit)]] : []),
      ...(discount > 0 ? [['Discount Given', `- ${formatMoney(discount)}`]] : []),
      ['ESTIMATED TOTAL', formatMoney(grandTotal)]
    ];

    const grandTotalIdx = summaryRows.findIndex(r => r[0] === 'ESTIMATED TOTAL');

    autoTable(doc, {
      startY: startSummaryY,
      margin: { left: summaryBoxX, right: 15 },
      body: summaryRows,
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 2.2,
        textColor: THEME.text,
        lineColor: [226, 232, 240],
        lineWidth: 0.1
      },
      columnStyles: {
        0: { cellWidth: 48, halign: 'left' },
        1: { cellWidth: 40, halign: 'right' }
      },
      didParseCell: (data) => {
        if (data.row.index === grandTotalIdx) {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = 8.5;
          data.cell.styles.textColor = THEME.primary;
          data.cell.styles.lineWidth = { top: 0.3, bottom: 0.3 };
          data.cell.styles.lineColor = [203, 213, 225];
        } else {
          if (data.column.index === 1) {
            data.cell.styles.fontStyle = 'bold';
          }
        }
      }
    });

    const summaryEndY = safeGetY(doc, startSummaryY + 45);
    const cleanNotes = quote.termsAndConditions || '';
    const opText = quote.operatorName?.startsWith('Assigned') ? quote.operatorName : `Assigned: ${quote.operatorName || 'Labour'}`;

    const detailEntries = [
      ...(quote.fuelType || fuel > 0 ? [{ label: 'Fuel / Oil:', value: `${quote.fuelType || 'Engine Oil'} supplied with machine` }] : []),
      ...(quote.operatorName || labour > 0 ? [{ label: 'Labour:', value: opText }] : []),
      ...(deposit > 0 ? [{ label: 'Deposit:', value: 'Refundable upon item return inspection' }] : []),
      ...(cleanNotes ? [{ label: 'Terms:', value: cleanNotes, multiline: true, maxLines: 3 }] : [])
    ];

    const sectionBottomY = drawRentalServiceDetailsBox(doc, {
      startSummaryY,
      summaryEndY,
      leftBoxX,
      leftBoxWidth,
      entries: detailEntries,
      includeSalesNotes: false
    });

    // Amount in Words
    const wordsY = Math.min(sectionBottomY + 6, pageHeight - 44);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...THEME.primary);
    doc.text('AMOUNT IN WORDS:', 15, wordsY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...THEME.text);
    const wordsLines = doc.splitTextToSize(amountToWords(grandTotal), pageWidth - 30);
    doc.text(wordsLines, 15, wordsY + 4.5);

    // Multi-page balanced footer on every page
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      drawFooter(doc, settings, i, totalPages);
    }
    if (mode === 'print') {
      doc.autoPrint();
      const blobUrl = doc.output('bloburl');
      const win = window.open(blobUrl, '_blank');
      if (!win) {
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        iframe.src = blobUrl;
        document.body.appendChild(iframe);
        iframe.onload = () => {
          try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
          } catch {
            doc.save(`Quotation_${quote.quotationNo || 'New'}.pdf`);
          }
        };
      }
    } else {
      doc.save(`Quotation_${quote.quotationNo || 'New'}.pdf`);
    }
  } catch (error) {
    console.error('Quotation PDF error:', error);
    toast.error('PDF download failed: ' + error.message);
  }
};