// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Attendance Export Utilities
// Supports Genuine CSV, Excel (.xls SpreadsheetML), PDF & Print Exports
// ──────────────────────────────────────────────────

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface AttendanceExportPayload {
  fileName: string;
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function escapeXml(val: string | number): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerDownload(blob: Blob, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildAttendanceCSV(payload: AttendanceExportPayload): string {
  const lines = [
    payload.headers.map(escapeCsvCell).join(','),
    ...payload.rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function exportAttendanceCSV(payload: AttendanceExportPayload): void {
  const csv = buildAttendanceCSV(payload);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, payload.fileName.endsWith('.csv') ? payload.fileName : `${payload.fileName}.csv`);
}

export function buildAttendanceExcelXml(payload: AttendanceExportPayload): string {
  const headerXml = `<Row ss:StyleID="Header">${payload.headers
    .map((h) => `<Cell><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
    .join('')}</Row>`;

  const bodyXml = payload.rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          const isNum = typeof cell === 'number' && Number.isFinite(cell);
          return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(cell)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('');

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#0B1F3A" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Attendance Report">
    <Table>
      ${headerXml}
      ${bodyXml}
    </Table>
  </Worksheet>
</Workbook>`;
}

export function exportAttendanceExcel(payload: AttendanceExportPayload): void {
  const xml = buildAttendanceExcelXml(payload);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const name = payload.fileName.replace(/\.(csv|xlsx?|pdf)$/i, '') + '.xls';
  triggerDownload(blob, name);
}

export function buildAttendancePDF(payload: AttendanceExportPayload): jsPDF {
  const landscape = payload.headers.length > 7;
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('GOLDEN LEAF FINANCE LIMITED', 32, 26);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.text(payload.title, 32, 46);

  if (payload.subtitle) {
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(payload.subtitle, pageWidth - 32, 46, { align: 'right' });
  }

  autoTable(doc, {
    startY: 78,
    head: [payload.headers],
    body: payload.rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: {
      fontSize: payload.headers.length > 10 ? 6.5 : 8,
      cellPadding: 4,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [11, 31, 58],
      textColor: [245, 208, 97],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 24, right: 24, bottom: 32 },
  });

  return doc;
}

export function exportAttendancePDF(payload: AttendanceExportPayload): void {
  const doc = buildAttendancePDF(payload);
  const name = payload.fileName.replace(/\.(csv|xlsx?|pdf)$/i, '') + '.pdf';
  doc.save(name);
}

export function printAttendanceTable(payload: AttendanceExportPayload): void {
  if (typeof window === 'undefined') return;
  const win = window.open('', '_blank', 'width=1100,height=780');
  if (!win) return;

  const ths = payload.headers.map((h) => `<th>${escapeXml(h)}</th>`).join('');
  const trs = payload.rows
    .map((r) => `<tr>${r.map((c) => `<td>${escapeXml(c)}</td>`).join('')}</tr>`)
    .join('');

  win.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>${escapeXml(payload.title)}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 20px; color: #0B1F3A; }
    h1 { font-size: 16px; margin: 0 0 4px; }
    p { font-size: 11px; color: #475569; margin: 0 0 14px; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    th { background: #0B1F3A; color: #F5D061; text-align: left; padding: 6px 8px; border: 1px solid #1E3A63; }
    td { padding: 5px 8px; border: 1px solid #CBD5E1; }
    tr:nth-child(even) td { background: #F8FAFC; }
    @media print { @page { size: landscape; margin: 10mm; } }
  </style>
</head>
<body>
  <h1>Golden Leaf Finance — ${escapeXml(payload.title)}</h1>
  <p>${escapeXml(payload.subtitle || `Generated: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`)}</p>
  <table>
    <thead><tr>${ths}</tr></thead>
    <tbody>${trs}</tbody>
  </table>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
  win.document.close();
}
