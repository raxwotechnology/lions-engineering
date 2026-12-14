const PX_PER_MM = 3.7795275591;
const DEFAULT_FONT_FAMILY =
  "'Nirmala UI', 'Iskoola Pota', 'Noto Sans Sinhala', 'Segoe UI', Arial, sans-serif";

export const hasUnicodeGlyphs = (val) => {
  if (val === null || val === undefined) return false;
  const s = String(val);
  return /[\u0D80-\u0DFF\u0B80-\u0BFF]|[^\u0020-\u024F\u2013\u2014\u2022\u00B7\n\r\t]/.test(s);
};

export const wrapCanvasLines = (ctx, text, maxWidth) => {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines = [];
  for (const para of paragraphs) {
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }
  return lines;
};

export const createUnicodeTextImage = (
  text,
  maxWidthMm,
  {
    fontSizePt = 8,
    fontWeight = '500',
    color = '#1e293b',
    align = 'left',
    lineHeightFactor = 1.38
  } = {}
) => {
  try {
    if (typeof document === 'undefined') return null;
    const SCALE = 4;
    const fontPx = Math.round(((fontSizePt * 96) / 72) * SCALE);
    const lineHeightPx = Math.ceil(fontPx * lineHeightFactor);
    const topPadPx = Math.ceil(fontPx * 0.32);
    const bottomPadPx = Math.ceil(fontPx * 0.24);
    const sidePadPx = 4;
    const maxCanvasWidth = Math.max(80, Math.round(maxWidthMm * PX_PER_MM * SCALE));

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    if (!mCtx) return null;

    const fontSpec = `${fontWeight} ${fontPx}px ${DEFAULT_FONT_FAMILY}`;
    mCtx.font = fontSpec;

    const lines = wrapCanvasLines(mCtx, String(text || ''), maxCanvasWidth - sidePadPx * 2);
    const maxLineWidthPx = lines.reduce(
      (maxW, line) => Math.max(maxW, mCtx.measureText(line).width),
      0
    );

    const canvasWidth =
      align === 'left'
        ? Math.min(maxCanvasWidth, Math.max(24, Math.ceil(maxLineWidthPx + sidePadPx * 2)))
        : maxCanvasWidth;
    const canvasHeight = Math.max(
      lineHeightPx + topPadPx + bottomPadPx,
      topPadPx + lines.length * lineHeightPx + bottomPadPx
    );

    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = fontSpec;
    ctx.fillStyle = color;
    ctx.textBaseline = 'top';

    if (align === 'right') {
      ctx.textAlign = 'right';
    } else if (align === 'center') {
      ctx.textAlign = 'center';
    } else {
      ctx.textAlign = 'left';
    }

    const drawX =
      align === 'right'
        ? canvas.width - sidePadPx
        : align === 'center'
          ? canvas.width / 2
          : sidePadPx;

    let y = topPadPx;
    lines.forEach((line) => {
      ctx.fillText(line, drawX, y);
      y += lineHeightPx;
    });

    const scaleDivisor = PX_PER_MM * SCALE;
    return {
      dataUrl: canvas.toDataURL('image/png'),
      widthMm: canvasWidth / scaleDivisor,
      heightMm: canvasHeight / scaleDivisor,
      topPadMm: topPadPx / scaleDivisor,
      lineCount: lines.length
    };
  } catch (err) {
    console.warn('Unicode PDF text image failed:', err);
    return null;
  }
};

export const drawSmartPdfText = (
  doc,
  text,
  x,
  y,
  {
    maxWidth = 85,
    fontSize = 8,
    fontWeight = 'normal',
    color = '#1e293b',
    align = 'left',
    lineHeightFactor = 1.35
  } = {}
) => {
  const str = String(text ?? '');
  if (!str) return 0;

  if (!hasUnicodeGlyphs(str)) {
    doc.text(str, x, y, align !== 'left' ? { align } : undefined);
    return fontSize * 0.45;
  }

  const img = createUnicodeTextImage(str, maxWidth, {
    fontSizePt: fontSize,
    fontWeight: fontWeight === 'bold' ? '700' : '500',
    color,
    align,
    lineHeightFactor
  });

  if (!img) {
    doc.text(str, x, y, align !== 'left' ? { align } : undefined);
    return fontSize * 0.45;
  }

  let drawX = x - img.topPadMm * 0.3;
  if (align === 'right') drawX = x - img.widthMm;
  else if (align === 'center') drawX = x - img.widthMm / 2;

  const drawY = y - fontSize * 0.32 - img.topPadMm;
  doc.addImage(img.dataUrl, 'PNG', drawX, drawY, img.widthMm, img.heightMm);
  return img.heightMm;
};

export const buildUnicodeAutoTableSupport = (
  bodyRows,
  columnWidthsMm = {},
  { fontSizePt = 8, color = '#1e293b', defaultWidthMm = 45, columnAligns = {} } = {}
) => {
  const cellImages = new Map();

  (bodyRows || []).forEach((row, rowIdx) => {
    if (!Array.isArray(row)) return;
    row.forEach((cellVal, colIdx) => {
      const str = String(cellVal ?? '');
      if (!hasUnicodeGlyphs(str)) return;
      const colW = columnWidthsMm[colIdx] || defaultWidthMm;
      const innerWidthMm = Math.max(12, colW - 5.2);
      const align = columnAligns[colIdx] || 'left';
      const img = createUnicodeTextImage(str, innerWidthMm, {
        fontSizePt,
        fontWeight: '500',
        color,
        align
      });
      if (img) {
        cellImages.set(`${rowIdx}_${colIdx}`, img);
      }
    });
  });

  return {
    cellImages,
    handleParseCell: (data) => {
      if (data.section !== 'body') return;
      const img = cellImages.get(`${data.row.index}_${data.column.index}`);
      if (!img) return;
      data.cell.text = [''];
      const neededH = img.heightMm + 3.2;
      if (!data.cell.styles.minCellHeight || data.cell.styles.minCellHeight < neededH) {
        data.cell.styles.minCellHeight = neededH;
      }
    },
    handleDrawCell: (data) => {
      if (data.section !== 'body') return;
      const img = cellImages.get(`${data.row.index}_${data.column.index}`);
      if (!img) return;
      const padLeft = typeof data.cell.padding === 'function' ? data.cell.padding('left') : 2.5;
      const padTop = typeof data.cell.padding === 'function' ? data.cell.padding('top') : 2;
      const imgY = data.cell.y + Math.max(padTop * 0.5, (data.cell.height - img.heightMm) / 2);
      docAddImageSafe(data.doc, img, data.cell.x + padLeft, imgY);
    }
  };
};

function docAddImageSafe(doc, img, x, y) {
  if (!doc || !img?.dataUrl) return;
  doc.addImage(img.dataUrl, 'PNG', x, y, img.widthMm, img.heightMm);
}
