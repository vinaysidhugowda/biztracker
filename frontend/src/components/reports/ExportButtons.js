import React, { useState } from 'react';
import Button from '../common/Button';

const toCSVValue = (value) => {
  const str = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
};

const BRAND = { primary: [67, 97, 238], ink: [15, 43, 87], muted: [100, 116, 139], border: [226, 232, 240], panel: [248, 250, 252] };

// Reusable "Export to PDF/Excel" action pair, driven by a columns/rows
// description plus optional `summary` (KPI label/value pairs) and
// `chartRef` (a DOM node to snapshot) so every report page can produce a
// genuinely presentable document - branded header, KPI strip, an embedded
// chart image, then the data table - not just a raw table dump. "Excel"
// export is CSV (Excel opens it natively) rather than a binary .xlsx,
// avoiding a new heavy dependency.
const ExportButtons = ({ title, subtitle, columns, rows, filename = 'report', summary, chartRef }) => {
  const [exporting, setExporting] = useState(false);
  const isDisabled = !rows || rows.length === 0 || exporting;

  const exportPDF = async () => {
    setExporting(true);
    try {
      const { jsPDF } = await import('jspdf');
      const autoTable = (await import('jspdf-autotable')).default;
      const html2canvas = (await import('html2canvas')).default;
      
      const doc = new jsPDF({
        orientation: columns.length > 5 ? 'landscape' : 'portrait',
        unit: 'mm',
        format: 'a4'
      });
      const pageWidth = doc.internal.pageSize.getWidth();
      const marginX = 14;

      // Branded header band
      doc.setFillColor(...BRAND.primary);
      doc.rect(0, 0, pageWidth, 26, 'F');
      doc.setFontSize(13);
      doc.setTextColor(255, 255, 255);
      doc.setFont(undefined, 'bold');
      doc.text('BizTracker', marginX, 11);
      doc.setFontSize(15);
      doc.text(title, marginX, 19.5);
      doc.setFont(undefined, 'normal');
      doc.setFontSize(8);
      doc.text(`Generated ${new Date().toLocaleString('en-IN')}`, pageWidth - marginX, 11, { align: 'right' });
      if (subtitle) {
        doc.text(subtitle, pageWidth - marginX, 19.5, { align: 'right' });
      }

      let y = 34;

      // KPI summary strip
      if (summary && summary.length > 0) {
        const gap = 4;
        const boxWidth = (pageWidth - marginX * 2 - gap * (summary.length - 1)) / summary.length;
        const boxHeight = 17;
        summary.forEach((item, i) => {
          const x = marginX + i * (boxWidth + gap);
          doc.setFillColor(...BRAND.panel);
          doc.setDrawColor(...BRAND.border);
          doc.roundedRect(x, y, boxWidth, boxHeight, 2, 2, 'FD');
          doc.setFontSize(6.5);
          doc.setTextColor(...BRAND.muted);
          doc.text(String(item.label).toUpperCase(), x + 3, y + 6);
          doc.setFontSize(10.5);
          doc.setTextColor(...BRAND.ink);
          doc.setFont(undefined, 'bold');
          doc.text(String(item.value), x + 3, y + 13);
          doc.setFont(undefined, 'normal');
        });
        y += boxHeight + 8;
      }

      // Chart snapshot (best-effort - a failed capture shouldn't block the
      // rest of the document from generating)
      if (chartRef && chartRef.current) {
        try {
          const canvas = await html2canvas(chartRef.current, { scale: 2, backgroundColor: '#ffffff', logging: false });
          const imgWidth = pageWidth - marginX * 2;
          const imgHeight = (canvas.height / canvas.width) * imgWidth;
          doc.addImage(canvas.toDataURL('image/png'), 'PNG', marginX, y, imgWidth, imgHeight);
          y += imgHeight + 8;
        } catch (captureError) {
          // Skip the chart image; the table below still carries the data.
        }
      }

      if (rows.length > 0) {
        autoTable(doc, {
          startY: y,
          head: [columns.map((col) => col.label)],
          body: rows.map((row) => columns.map((col) => row[col.key] ?? '')),
          styles: { fontSize: 8, cellPadding: 2.5 },
          headStyles: { fillColor: BRAND.primary, textColor: 255, fontStyle: 'bold' },
          alternateRowStyles: { fillColor: BRAND.panel },
          margin: { left: marginX, right: marginX }
        });
      }

      const pageCount = doc.internal.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(7.5);
        doc.setTextColor(...BRAND.muted);
        doc.text(`Page ${i} of ${pageCount}  ·  BizTracker Reports`, pageWidth / 2, pageHeight - 8, { align: 'center' });
      }

      doc.save(`${filename}.pdf`);
    } finally {
      setExporting(false);
    }
  };

  const exportCSV = () => {
    const header = columns.map((col) => toCSVValue(col.label)).join(',');
    const body = rows.map((row) => columns.map((col) => toCSVValue(row[col.key])).join(',')).join('\n');
    const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filename}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" icon="fa-file-pdf" loading={exporting} onClick={exportPDF} disabled={isDisabled}>
        PDF
      </Button>
      <Button variant="outline" size="sm" icon="fa-file-csv" onClick={exportCSV} disabled={isDisabled}>
        Excel
      </Button>
    </div>
  );
};

export default ExportButtons;
