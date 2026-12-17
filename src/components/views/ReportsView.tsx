import React, { useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  BarChart3,
  Briefcase,
  Calendar,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Lock,
  RotateCcw,
  Timer,
  TrendingUp,
  AlertTriangle,
  Users,
  X,
} from 'lucide-react';
import {
  Advocate,
  Client,
  DeadlineItem,
  FeeNote,
  LegalMatter,
  PaymentRecord,
  TaskItem,
  TimeEntry,
} from '../../types';
import { isSysAdminUser } from '../../utils/staffStorage';
import { loadChambersSettings } from '../../utils/settingsStorage';
import { namesMatch } from '../../utils/visibilityRules';
import {
  AgingBucketFilter,
  AgingBucketKey,
  AGING_BUCKET_META,
  calculateAgedReceivables,
  calculateFeesBilledVsCollected,
  calculateMatterStatusOverview,
  calculateUnbilledTimeWip,
  calculateUpcomingCourtDates,
  DateRangePreset,
  formatCompactKES,
  formatDisplayDate,
  formatHours,
  formatISODate,
  formatKES,
  formatPercent,
  MATTER_STATUS_ACTIVE_PREFIX,
  ReportId,
  resolveDateRange,
  safeNum,
  scopeReportData,
  UpcomingHorizonDays,
  UpcomingUrgencyFilter,
} from '../../utils/reportCalculations';

export interface ReportsViewProps {
  matters: LegalMatter[];
  clients: Client[];
  tasks: TaskItem[];
  deadlines: DeadlineItem[];
  feeNotes: FeeNote[];
  payments: PaymentRecord[];
  timeEntries: TimeEntry[];
  advocates: Advocate[];
  currentAdvocate: Advocate;
  isManagingAdvocate: boolean;
  canAccessBilling: boolean;
  canExportReports: boolean;
  isLoading?: boolean;
}

interface ReportDefinition {
  id: ReportId;
  title: string;
  shortTitle: string;
  description: string;
  requiresBilling: boolean;
  icon: React.ElementType;
  category: 'Financial' | 'Practice';
}

const REPORT_DEFINITIONS: ReadonlyArray<ReportDefinition> = [
  {
    id: 'fees_billed_vs_collected',
    title: 'Fees Billed vs Collected',
    shortTitle: 'Billed vs Collected',
    description: 'Monthly fee notes issued compared against active payment receipts.',
    requiresBilling: true,
    icon: TrendingUp,
    category: 'Financial',
  },
  {
    id: 'aged_receivables',
    title: 'Aged Receivables',
    shortTitle: 'Aged Receivables',
    description: 'Open fee note balances grouped by days past due date and client.',
    requiresBilling: true,
    icon: Clock,
    category: 'Financial',
  },
  {
    id: 'matter_status_overview',
    title: 'Matter Status Overview',
    shortTitle: 'Matter Status',
    description: 'Counts by status, practice area, priority, and responsible advocate.',
    requiresBilling: false,
    icon: Briefcase,
    category: 'Practice',
  },
  {
    id: 'upcoming_court_dates',
    title: 'Upcoming Court Dates & Deadlines',
    shortTitle: 'Court Dates & Deadlines',
    description: 'Combined schedule of matter court dates and open deadlines.',
    requiresBilling: false,
    icon: CalendarClock,
    category: 'Practice',
  },
  {
    id: 'unbilled_time_wip',
    title: 'Unbilled Time (WIP)',
    shortTitle: 'Unbilled Time (WIP)',
    description: 'Billable time entries not yet invoiced, grouped by matter and advocate.',
    requiresBilling: true,
    icon: Timer,
    category: 'Financial',
  },
];

const DATE_PRESET_OPTIONS: ReadonlyArray<{ id: DateRangePreset; label: string }> = [
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'this_quarter', label: 'This quarter' },
  { id: 'this_year', label: 'This year' },
  { id: 'custom', label: 'Custom' },
];

const HORIZON_OPTIONS: ReadonlyArray<UpcomingHorizonDays> = [7, 14, 30];

type WipGroupingMode = 'matter_advocate' | 'matter' | 'advocate';

interface ExportColumn {
  header: string;
  align?: 'left' | 'right';
  weight: number;
}

interface ExportDataset {
  title: string;
  slug: string;
  orientation: 'portrait' | 'landscape';
  dateRangeText: string;
  filterText: string;
  summaryItems: Array<{ label: string; value: string }>;
  columns: ExportColumn[];
  rows: string[][];
  urgentRowIndices?: Set<number>;
  footerRow?: string[];
}

function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  // Neutralize spreadsheet formula prefixes before quoting
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

function downloadCsvFile(dataset: ExportDataset, firmName: string, generatedAt: Date): void {
  const lines: string[] = [
    [firmName, dataset.title].map(sanitizeCsvCell).join(','),
    ['Period', dataset.dateRangeText, 'Filter', dataset.filterText, 'Generated', formatDisplayDate(generatedAt)]
      .map(sanitizeCsvCell)
      .join(','),
    '',
    dataset.columns.map((c) => sanitizeCsvCell(c.header)).join(','),
    ...dataset.rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ];

  if (dataset.footerRow && dataset.footerRow.length > 0) {
    lines.push(dataset.footerRow.map(sanitizeCsvCell).join(','));
  }

  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeSlug = dataset.slug.replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  link.href = url;
  link.setAttribute('download', `chambers-report-${safeSlug}-${formatISODate(generatedAt)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toPdfText(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '|')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hexToRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!hex || typeof hex !== 'string') return fallback;
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  return [
    parseInt(cleaned.slice(0, 2), 16),
    parseInt(cleaned.slice(2, 4), 16),
    parseInt(cleaned.slice(4, 6), 16),
  ];
}

function downloadPdfFile(
  dataset: ExportDataset,
  firmName: string,
  brandNavyHex: string | undefined,
  generatedAt: Date
): void {
  const doc = new jsPDF({
    orientation: dataset.orientation,
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const usableWidth = pageWidth - marginX * 2;
  const navy = hexToRgb(brandNavyHex, [11, 31, 45]);
  const generatedLabel = formatDisplayDate(generatedAt);

  // Header band
  doc.setFillColor(navy[0], navy[1], navy[2]);
  doc.rect(0, 0, pageWidth, 27, 'F');

  // Amber accent bar
  doc.setFillColor(245, 158, 11);
  doc.rect(0, 27, pageWidth, 1.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(toPdfText(firmName), marginX, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(253, 230, 138);
  doc.text(toPdfText(dataset.title), marginX, 18.5);

  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(toPdfText(`Period: ${dataset.dateRangeText}`), pageWidth - marginX, 11, { align: 'right' });
  doc.text(toPdfText(`Generated: ${generatedLabel}`), pageWidth - marginX, 16.5, { align: 'right' });
  doc.text(toPdfText(`Scope: ${dataset.filterText}`), pageWidth - marginX, 22, { align: 'right' });

  let cursorY = 34;

  // KPI summary boxes
  if (dataset.summaryItems.length > 0) {
    const gap = 3;
    const count = dataset.summaryItems.length;
    const boxWidth = (usableWidth - gap * (count - 1)) / count;
    const boxHeight = 14.5;

    dataset.summaryItems.forEach((item, idx) => {
      const x = marginX + idx * (boxWidth + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, cursorY, boxWidth, boxHeight, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(toPdfText(item.label).toUpperCase(), x + 2.5, cursorY + 5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(count >= 6 ? 8 : 9.5);
      doc.setTextColor(15, 23, 42);
      const valLines = doc.splitTextToSize(toPdfText(item.value), boxWidth - 5);
      doc.text(valLines[0] || '-', x + 2.5, cursorY + 11);
    });

    cursorY += boxHeight + 6;
  }

  // Compute column widths from weights
  const totalWeight = dataset.columns.reduce((sum, col) => sum + col.weight, 0) || 1;
  const colWidths = dataset.columns.map((col) => (usableWidth * col.weight) / totalWeight);
  const cellPadX = 2;
  const headerHeight = 7.5;
  const lineHeight = 3.7;
  const footerReserved = 14;

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.rect(marginX, cursorY, usableWidth, headerHeight, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);

    let x = marginX;
    dataset.columns.forEach((col, idx) => {
      const w = colWidths[idx];
      const text = toPdfText(col.header);
      if (col.align === 'right') {
        doc.text(text, x + w - cellPadX, cursorY + 5, { align: 'right' });
      } else {
        doc.text(text, x + cellPadX, cursorY + 5);
      }
      x += w;
    });

    cursorY += headerHeight;
  };

  drawTableHeader();

  doc.setFontSize(7.4);
  dataset.rows.forEach((row, rowIndex) => {
    const wrappedCells = dataset.columns.map((_, colIdx) => {
      const text = toPdfText(row[colIdx] ?? '-');
      const maxWidth = Math.max(8, colWidths[colIdx] - cellPadX * 2);
      const lines = doc.splitTextToSize(text || '-', maxWidth) as string[];
      return lines.slice(0, 4);
    });
    const maxLines = Math.max(1, ...wrappedCells.map((l) => l.length));
    const rowHeight = Math.max(6.2, maxLines * lineHeight + 2.4);

    if (cursorY + rowHeight > pageHeight - footerReserved) {
      doc.addPage();
      cursorY = 14;
      drawTableHeader();
      doc.setFontSize(7.4);
    }

    const isUrgent = Boolean(dataset.urgentRowIndices?.has(rowIndex));
    if (isUrgent) {
      doc.setFillColor(254, 242, 242);
      doc.rect(marginX, cursorY, usableWidth, rowHeight, 'F');
    } else if (rowIndex % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, cursorY, usableWidth, rowHeight, 'F');
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(marginX, cursorY + rowHeight, marginX + usableWidth, cursorY + rowHeight);

    doc.setFont('helvetica', isUrgent ? 'bold' : 'normal');
    if (isUrgent) {
      doc.setTextColor(153, 27, 27);
    } else {
      doc.setTextColor(30, 41, 59);
    }

    let x = marginX;
    wrappedCells.forEach((lines, colIdx) => {
      const col = dataset.columns[colIdx];
      const w = colWidths[colIdx];
      lines.forEach((line, lineIdx) => {
        const y = cursorY + 4.2 + lineIdx * lineHeight;
        if (col.align === 'right') {
          doc.text(line, x + w - cellPadX, y, { align: 'right' });
        } else {
          doc.text(line, x + cellPadX, y);
        }
      });
      x += w;
    });

    cursorY += rowHeight;
  });

  if (dataset.footerRow && dataset.footerRow.length > 0) {
    const footerHeight = 7.5;
    if (cursorY + footerHeight > pageHeight - footerReserved) {
      doc.addPage();
      cursorY = 14;
      drawTableHeader();
    }
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.rect(marginX, cursorY, usableWidth, footerHeight, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(15, 23, 42);

    let x = marginX;
    dataset.columns.forEach((col, colIdx) => {
      const w = colWidths[colIdx];
      const text = toPdfText(dataset.footerRow?.[colIdx] ?? '');
      if (col.align === 'right') {
        doc.text(text, x + w - cellPadX, cursorY + 5, { align: 'right' });
      } else {
        doc.text(text, x + cellPadX, cursorY + 5);
      }
      x += w;
    });
  }

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(toPdfText(`${firmName} - Confidential Chambers Report`), marginX, pageHeight - 6);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 6, { align: 'right' });
  }

  const safeSlug = dataset.slug.replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  doc.save(`chambers-report-${safeSlug}-${formatISODate(generatedAt)}.pdf`);
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Active - In Court':
      return 'bg-[#0b1f2d]/10 text-[#0b1f2d] border-[#0b1f2d]/20';
    case 'Filing Pending':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Interlocutory':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'Settlement Negotiation':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'Completed':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Archived':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function getStatusDotClass(status: string): string {
  switch (status) {
    case 'Active - In Court':
      return 'bg-[#0b1f2d]';
    case 'Filing Pending':
      return 'bg-amber-600';
    case 'Interlocutory':
      return 'bg-[#0070ba]';
    case 'Settlement Negotiation':
      return 'bg-teal-600';
    case 'Completed':
      return 'bg-emerald-600';
    case 'Archived':
      return 'bg-slate-500';
    default:
      return 'bg-slate-400';
  }
}

function getPriorityBadgeClass(priority: string): string {
  switch (priority) {
    case 'High':
    case 'Urgent':
    case 'Critical':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'Medium':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Low':
      return 'bg-teal-50 text-teal-700 border-teal-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function getPriorityDotClass(priority: string): string {
  switch (priority) {
    case 'High':
      return 'bg-red-600';
    case 'Medium':
      return 'bg-amber-600';
    case 'Low':
      return 'bg-teal-600';
    default:
      return 'bg-slate-500';
  }
}

function getBucketAccentClass(key: AgingBucketKey): string {
  switch (key) {
    case 'current':
      return 'border-t-teal-600';
    case '1_30':
      return 'border-t-[#0070ba]';
    case '31_60':
      return 'border-t-amber-600';
    case '61_90':
      return 'border-t-orange-600';
    case '90_plus':
      return 'border-t-red-600';
  }
}

function getBucketBadgeClass(key: AgingBucketKey): string {
  switch (key) {
    case 'current':
      return 'bg-teal-50 text-teal-700 border-teal-200';
    case '1_30':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case '31_60':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case '61_90':
      return 'bg-orange-50 text-orange-800 border-orange-200';
    case '90_plus':
      return 'bg-red-50 text-red-700 border-red-200';
  }
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number | string;
  dataKey?: string;
  payload?: Record<string, unknown>;
}

const BillingChartTooltip: React.FC<{
  active?: boolean;
  label?: string;
  payload?: CustomTooltipPayloadItem[];
}> = ({ active, label, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const billed = safeNum(payload.find((p) => p.dataKey === 'billed')?.value);
  const collected = safeNum(payload.find((p) => p.dataKey === 'collected')?.value);
  const diff = billed - collected;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-lg text-xs space-y-1.5">
      <p className="font-semibold text-slate-900 border-b border-slate-100 pb-1">{label}</p>
      <div className="flex items-center justify-between gap-5">
        <span className="flex items-center gap-1.5 text-slate-600">
          <span className="h-2 w-2 rounded-xs bg-[#0b1f2d]" />
          Billed
        </span>
        <span className="font-semibold text-slate-900 tabular-nums">{formatKES(billed)}</span>
      </div>
      <div className="flex items-center justify-between gap-5">
        <span className="flex items-center gap-1.5 text-slate-600">
          <span className="h-2 w-2 rounded-xs bg-teal-600" />
          Collected
        </span>
        <span className="font-semibold text-slate-900 tabular-nums">{formatKES(collected)}</span>
      </div>
      <div className="flex items-center justify-between gap-5 pt-1 border-t border-slate-100">
        <span className="text-slate-500">Difference</span>
        <span
          className={`font-semibold tabular-nums ${
            diff > 0 ? 'text-amber-700' : diff < 0 ? 'text-teal-700' : 'text-slate-700'
          }`}
        >
          {formatKES(diff)}
        </span>
      </div>
    </div>
  );
};

const AgingChartTooltip: React.FC<{
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload as { label?: string; amount?: number; count?: number } | undefined;
  if (!row) return null;
  const count = safeNum(row.count);
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg text-xs space-y-1">
      <p className="font-semibold text-slate-900">{row.label}</p>
      <p className="font-semibold text-slate-900 tabular-nums">{formatKES(row.amount)}</p>
      <p className="text-slate-500">
        {count} {count === 1 ? 'invoice' : 'invoices'}
      </p>
    </div>
  );
};

const CountChartTooltip: React.FC<{
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  unitSingular: string;
  unitPlural: string;
  total?: number;
}> = ({ active, payload, unitSingular, unitPlural, total }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload as { label?: string; count?: number } | undefined;
  if (!row) return null;
  const count = safeNum(row.count);
  const pct = total && total > 0 ? ` (${formatPercent((count / total) * 100)})` : '';
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg text-xs space-y-0.5">
      <p className="font-semibold text-slate-900">{row.label}</p>
      <p className="text-slate-700 tabular-nums">
        {count} {count === 1 ? unitSingular : unitPlural}
        {pct}
      </p>
    </div>
  );
};

const WipChartTooltip: React.FC<{
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload as
    | { matterRef?: string; matterTitle?: string; valueKES?: number; hours?: number; entryCount?: number }
    | undefined;
  if (!row) return null;
  const entries = safeNum(row.entryCount);
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-lg text-xs max-w-xs space-y-1">
      {row.matterRef && row.matterRef !== '-' && (
        <p className="font-mono text-[11px] text-slate-500">{row.matterRef}</p>
      )}
      <p className="font-semibold text-slate-900 leading-snug">{row.matterTitle}</p>
      <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
        <span className="text-slate-500">Unbilled Value</span>
        <span className="font-semibold text-slate-900 tabular-nums">{formatKES(row.valueKES)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-500">Unbilled Hours</span>
        <span className="font-medium text-slate-800 tabular-nums">{formatHours(row.hours)}</span>
      </div>
      <p className="text-[11px] text-slate-400">
        {entries} {entries === 1 ? 'time entry' : 'time entries'}
      </p>
    </div>
  );
};

const ReportLoadingSkeleton: React.FC = () => (
  <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Loading report data">
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="h-3 w-24 rounded bg-slate-200" />
          <div className="h-7 w-32 rounded bg-slate-200" />
          <div className="h-3 w-20 rounded bg-slate-100" />
        </div>
      ))}
    </div>
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="h-4 w-48 rounded bg-slate-200" />
      <div className="h-64 w-full rounded-lg bg-slate-100" />
    </div>
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
      <div className="h-4 w-40 rounded bg-slate-200" />
      {[0, 1, 2, 3, 4].map((idx) => (
        <div key={idx} className="h-9 w-full rounded bg-slate-100" />
      ))}
    </div>
  </div>
);

interface EmptyReportStateProps {
  icon: React.ElementType;
  title: string;
  description: string;
  canReset: boolean;
  onReset: () => void;
}

const EmptyReportState: React.FC<EmptyReportStateProps> = ({
  icon: Icon,
  title,
  description,
  canReset,
  onReset,
}) => (
  <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center shadow-2xs">
    <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
      <Icon className="h-6 w-6" />
    </div>
    <h3 className="text-base font-semibold text-slate-900">{title}</h3>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">{description}</p>
    {canReset && (
      <button
        type="button"
        onClick={onReset}
        className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        Reset filters
      </button>
    )}
  </div>
);

interface FilterSelectOption {
  value: string;
  label: string;
}

interface FilterSelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<FilterSelectOption>;
  allLabel: string;
}

const FilterSelect: React.FC<FilterSelectProps> = ({
  id,
  label,
  value,
  onChange,
  options,
  allLabel,
}) => {
  const isFiltered = value !== 'all';
  return (
    <div className="flex flex-col gap-1 min-w-[155px] flex-1 sm:flex-initial">
      <label
        htmlFor={id}
        className="text-[11px] font-semibold uppercase tracking-wider text-slate-500"
      >
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full appearance-none rounded-lg border py-1.5 pl-3 pr-8 text-xs font-medium transition-colors focus:border-[#0b1f2d] focus:outline-none ${
            isFiltered
              ? 'border-[#0b1f2d] bg-[#0b1f2d]/[0.04] text-[#0b1f2d]'
              : 'border-slate-300 bg-white text-slate-800'
          }`}
        >
          <option value="all">{allLabel}</option>
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      </div>
    </div>
  );
};

const MATTER_STATUS_BASE_OPTIONS: ReadonlyArray<FilterSelectOption> = [
  { value: 'Active - In Court', label: 'Active - In Court' },
  { value: 'Filing Pending', label: 'Filing Pending' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Archived', label: 'Archived' },
  { value: MATTER_STATUS_ACTIVE_PREFIX, label: 'Active - (All)' },
  { value: 'Interlocutory', label: 'Interlocutory' },
  { value: 'Settlement Negotiation', label: 'Settlement Negotiation' },
];

const INVOICE_STATUS_DEFAULTS = ['Unpaid', 'Partially Paid', 'Paid', 'Overdue', 'Pending'];
const OPEN_INVOICE_STATUS_DEFAULTS = ['Unpaid', 'Partially Paid', 'Overdue', 'Pending'];
const PAYMENT_METHOD_DEFAULTS = ['M-Pesa', 'Bank Transfer', 'Cheque'];
const MATTER_PRIORITY_DEFAULTS = ['High', 'Medium', 'Low'];
const UPCOMING_PRIORITY_DEFAULTS = ['Urgent', 'High', 'Medium', 'Low'];
const ACTIVITY_TYPE_DEFAULTS = [
  'Court Appearance',
  'Legal Research',
  'Document Drafting',
  'Client Consultation',
  'Negotiation',
];

const UPCOMING_URGENCY_OPTIONS: ReadonlyArray<FilterSelectOption> = [
  { value: 'overdue', label: 'Overdue only' },
  { value: 'within_48h', label: 'Due within 48 hours' },
  { value: 'urgent', label: 'Overdue & within 48h' },
  { value: 'upcoming_later', label: 'Upcoming (3+ days)' },
];

const AGING_BUCKET_FILTER_OPTIONS: ReadonlyArray<FilterSelectOption> = [
  { value: 'overdue', label: 'All overdue (1+ days)' },
  ...AGING_BUCKET_META.map((b) => ({ value: b.key, label: b.label })),
];

function buildUniqueSortedOptions(values: ReadonlyArray<string | undefined | null>): FilterSelectOption[] {
  const byKey = new Map<string, string>();
  for (const raw of values) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '-') continue;
    const key = trimmed.toLowerCase().replace(/\s+/g, ' ');
    if (!byKey.has(key)) byKey.set(key, trimmed);
  }
  return Array.from(byKey.values())
    .sort((a, b) => a.localeCompare(b))
    .map((label) => ({ value: label, label }));
}

function mergeOrderedOptions(
  defaults: ReadonlyArray<string>,
  observed: ReadonlyArray<string | undefined | null>
): FilterSelectOption[] {
  const seen = new Set<string>();
  const result: FilterSelectOption[] = [];
  for (const label of defaults) {
    const key = label.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push({ value: label, label });
  }
  const extras: string[] = [];
  for (const raw of observed) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '-') continue;
    const key = trimmed.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) continue;
    seen.add(key);
    extras.push(trimmed);
  }
  extras.sort((a, b) => a.localeCompare(b)).forEach((label) => result.push({ value: label, label }));
  return result;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  matters,
  clients,
  tasks,
  deadlines,
  feeNotes,
  payments,
  timeEntries,
  advocates,
  currentAdvocate,
  canAccessBilling,
  canExportReports,
  isLoading = false,
}) => {
  const [selectedReport, setSelectedReport] = useState<ReportId>(() =>
    canAccessBilling ? 'fees_billed_vs_collected' : 'matter_status_overview'
  );
  const [datePreset, setDatePreset] = useState<DateRangePreset>('this_year');
  const [customStart, setCustomStart] = useState<string>(() => {
    const now = new Date();
    return formatISODate(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [customEnd, setCustomEnd] = useState<string>(() => formatISODate(new Date()));
  const [selectedAdvocateId, setSelectedAdvocateId] = useState<string>('all');
  const [horizonDays, setHorizonDays] = useState<UpcomingHorizonDays>(14);
  const [expandedClientKeys, setExpandedClientKeys] = useState<Record<string, boolean>>({});
  const [wipGrouping, setWipGrouping] = useState<WipGroupingMode>('matter_advocate');

  // Report-specific filters
  const [billingClient, setBillingClient] = useState<string>('all');
  const [billingInvoiceStatus, setBillingInvoiceStatus] = useState<string>('all');
  const [billingPaymentMethod, setBillingPaymentMethod] = useState<string>('all');

  const [agingClient, setAgingClient] = useState<string>('all');
  const [agingBucket, setAgingBucket] = useState<AgingBucketFilter>('all');
  const [agingInvoiceStatus, setAgingInvoiceStatus] = useState<string>('all');

  const [matterStatusFilter, setMatterStatusFilter] = useState<string>('all');
  const [matterPracticeArea, setMatterPracticeArea] = useState<string>('all');
  const [matterPriority, setMatterPriority] = useState<string>('all');
  const [matterClient, setMatterClient] = useState<string>('all');

  const [upcomingUrgency, setUpcomingUrgency] = useState<UpcomingUrgencyFilter>('all');
  const [upcomingType, setUpcomingType] = useState<string>('all');
  const [upcomingPriority, setUpcomingPriority] = useState<string>('all');
  const [upcomingClient, setUpcomingClient] = useState<string>('all');

  const [wipMatterKey, setWipMatterKey] = useState<string>('all');
  const [wipClient, setWipClient] = useState<string>('all');
  const [wipActivityType, setWipActivityType] = useState<string>('all');

  const activeReportDef = useMemo(
    () => REPORT_DEFINITIONS.find((r) => r.id === selectedReport) ?? REPORT_DEFINITIONS[0],
    [selectedReport]
  );

  const isSelectedReportLocked = activeReportDef.requiresBilling && !canAccessBilling;

  // Scope all records through visibilityRules so non-managing staff only see their authorized matters
  const scopedData = useMemo(
    () =>
      scopeReportData({
        matters,
        clients,
        tasks,
        deadlines,
        feeNotes,
        payments,
        timeEntries,
        currentAdvocate,
      }),
    [matters, clients, tasks, deadlines, feeNotes, payments, timeEntries, currentAdvocate]
  );

  // Build advocate dropdown options (exclude hidden system admin; limit non-managing users to advocates appearing in their scoped records)
  const advocateOptions = useMemo(() => {
    const nonAdmin = (Array.isArray(advocates) ? advocates : []).filter((a) => !isSysAdminUser(a));
    if (scopedData.canViewAll) {
      return [...nonAdmin].sort((a, b) => a.name.localeCompare(b.name));
    }
    const visibleNames = new Set<string>();
    if (currentAdvocate?.name) visibleNames.add(currentAdvocate.name);
    scopedData.matters.forEach((m) => {
      if (m.responsibleAdvocateName) visibleNames.add(m.responsibleAdvocateName);
    });
    scopedData.deadlines.forEach((d) => {
      if (d.advocateName) visibleNames.add(d.advocateName);
    });
    scopedData.timeEntries.forEach((te) => {
      if (te.advocateName) visibleNames.add(te.advocateName);
    });

    const filtered = nonAdmin.filter((a) => {
      if (a.id === currentAdvocate?.id) return true;
      for (const name of visibleNames) {
        if (namesMatch(a.name, name)) return true;
      }
      return false;
    });
    return filtered.sort((a, b) => a.name.localeCompare(b.name));
  }, [advocates, scopedData, currentAdvocate]);

  const selectedAdvocate = useMemo(() => {
    if (selectedAdvocateId === 'all') return null;
    return advocateOptions.find((a) => a.id === selectedAdvocateId) ?? null;
  }, [advocateOptions, selectedAdvocateId]);

  const resolvedRange = useMemo(
    () => resolveDateRange(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );

  // Option lists for report-specific filters (derived from scoped data + known defaults)
  const matterStatusOptions = useMemo<FilterSelectOption[]>(() => {
    const knownExact = new Set(
      MATTER_STATUS_BASE_OPTIONS.filter((o) => o.value !== MATTER_STATUS_ACTIVE_PREFIX).map((o) =>
        o.value.toLowerCase().replace(/\s+/g, ' ')
      )
    );
    const extras = new Map<string, string>();
    scopedData.matters.forEach((m) => {
      const trimmed = typeof m.status === 'string' ? m.status.trim() : '';
      if (!trimmed) return;
      const key = trimmed.toLowerCase().replace(/\s+/g, ' ');
      if (!knownExact.has(key) && !extras.has(key)) {
        extras.set(key, trimmed);
      }
    });
    const extraOptions = Array.from(extras.values())
      .sort((a, b) => a.localeCompare(b))
      .map((label) => ({ value: label, label }));
    return [...MATTER_STATUS_BASE_OPTIONS, ...extraOptions];
  }, [scopedData.matters]);

  const practiceAreaOptions = useMemo(
    () => buildUniqueSortedOptions(scopedData.matters.map((m) => m.practiceArea)),
    [scopedData.matters]
  );

  const matterPriorityOptions = useMemo(
    () => mergeOrderedOptions(MATTER_PRIORITY_DEFAULTS, scopedData.matters.map((m) => m.priority)),
    [scopedData.matters]
  );

  const matterClientOptions = useMemo(
    () =>
      buildUniqueSortedOptions([
        ...scopedData.clients.map((c) => c.name),
        ...scopedData.matters.map((m) => m.clientName),
      ]),
    [scopedData.clients, scopedData.matters]
  );

  const billingClientOptions = useMemo(
    () =>
      buildUniqueSortedOptions([
        ...scopedData.feeNotes.map((fn) => fn.clientName),
        ...scopedData.payments.map((p) => p.clientName),
        ...scopedData.clients.map((c) => c.name),
      ]),
    [scopedData.feeNotes, scopedData.payments, scopedData.clients]
  );

  const billingInvoiceStatusOptions = useMemo(
    () =>
      mergeOrderedOptions(
        INVOICE_STATUS_DEFAULTS,
        scopedData.feeNotes
          .map((fn) => fn.status)
          .filter((s) => {
            const k = String(s || '').trim().toLowerCase();
            return k !== 'cancelled' && k !== 'canceled' && k !== 'void' && k !== 'voided';
          })
      ),
    [scopedData.feeNotes]
  );

  const paymentMethodOptions = useMemo(
    () =>
      mergeOrderedOptions(
        PAYMENT_METHOD_DEFAULTS,
        scopedData.payments.map(
          (p) => p.paymentMethod ?? ((p as unknown as Record<string, string | undefined>).payment_method)
        )
      ),
    [scopedData.payments]
  );

  const agingClientOptions = useMemo(
    () =>
      buildUniqueSortedOptions([
        ...scopedData.feeNotes.map((fn) => fn.clientName),
        ...scopedData.clients.map((c) => c.name),
      ]),
    [scopedData.feeNotes, scopedData.clients]
  );

  const agingInvoiceStatusOptions = useMemo(
    () =>
      mergeOrderedOptions(
        OPEN_INVOICE_STATUS_DEFAULTS,
        scopedData.feeNotes
          .map((fn) => fn.status)
          .filter((s) => {
            const k = String(s || '').trim().toLowerCase();
            return (
              k !== 'paid' &&
              k !== 'cancelled' &&
              k !== 'canceled' &&
              k !== 'void' &&
              k !== 'voided'
            );
          })
      ),
    [scopedData.feeNotes]
  );

  const upcomingBaseReport = useMemo(
    () =>
      calculateUpcomingCourtDates({
        matters: scopedData.matters,
        deadlines: scopedData.deadlines,
        clients: scopedData.clients,
        horizonDays,
        selectedAdvocate,
      }),
    [scopedData, horizonDays, selectedAdvocate]
  );

  const upcomingTypeOptions = useMemo(
    () =>
      buildUniqueSortedOptions([
        ...upcomingBaseReport.rows.map((r) => r.type),
        ...scopedData.deadlines.map((d) => d.category),
      ]),
    [upcomingBaseReport.rows, scopedData.deadlines]
  );

  const upcomingPriorityOptions = useMemo(
    () =>
      mergeOrderedOptions(UPCOMING_PRIORITY_DEFAULTS, [
        ...upcomingBaseReport.rows.map((r) => r.priority),
        ...scopedData.deadlines.map((d) => d.priority),
      ]),
    [upcomingBaseReport.rows, scopedData.deadlines]
  );

  const wipBaseReport = useMemo(() => {
    if (!canAccessBilling) return null;
    return calculateUnbilledTimeWip({
      timeEntries: scopedData.timeEntries,
      matters: scopedData.matters,
      range: resolvedRange,
      selectedAdvocate,
    });
  }, [canAccessBilling, scopedData, resolvedRange, selectedAdvocate]);

  const wipMatterOptions = useMemo<FilterSelectOption[]>(() => {
    if (!wipBaseReport) return [];
    return [...wipBaseReport.byMatter]
      .sort((a, b) => a.matterTitle.localeCompare(b.matterTitle))
      .map((m) => ({
        value: m.matterKey,
        label: m.matterRef !== '-' ? `${m.matterRef} - ${m.matterTitle}` : m.matterTitle,
      }));
  }, [wipBaseReport]);

  const wipActivityOptions = useMemo(
    () =>
      mergeOrderedOptions(
        ACTIVITY_TYPE_DEFAULTS,
        scopedData.timeEntries.map(
          (te) => te.activityType ?? ((te as unknown as Record<string, string | undefined>).activity_type)
        )
      ),
    [scopedData.timeEntries]
  );

  const billingReport = useMemo(() => {
    if (!canAccessBilling) return null;
    return calculateFeesBilledVsCollected({
      feeNotes: scopedData.feeNotes,
      payments: scopedData.payments,
      matters: scopedData.matters,
      range: resolvedRange,
      selectedAdvocate,
      filters: {
        clientName: billingClient,
        invoiceStatus: billingInvoiceStatus,
        paymentMethod: billingPaymentMethod,
      },
    });
  }, [
    canAccessBilling,
    scopedData,
    resolvedRange,
    selectedAdvocate,
    billingClient,
    billingInvoiceStatus,
    billingPaymentMethod,
  ]);

  const agingReport = useMemo(() => {
    if (!canAccessBilling) return null;
    return calculateAgedReceivables({
      feeNotes: scopedData.feeNotes,
      matters: scopedData.matters,
      range: resolvedRange,
      selectedAdvocate,
      filters: {
        clientName: agingClient,
        bucket: agingBucket,
        invoiceStatus: agingInvoiceStatus,
      },
    });
  }, [
    canAccessBilling,
    scopedData,
    resolvedRange,
    selectedAdvocate,
    agingClient,
    agingBucket,
    agingInvoiceStatus,
  ]);

  const matterOverviewReport = useMemo(
    () =>
      calculateMatterStatusOverview({
        matters: scopedData.matters,
        clients: scopedData.clients,
        range: resolvedRange,
        selectedAdvocate,
        filters: {
          status: matterStatusFilter,
          practiceArea: matterPracticeArea,
          priority: matterPriority,
          clientName: matterClient,
        },
      }),
    [
      scopedData,
      resolvedRange,
      selectedAdvocate,
      matterStatusFilter,
      matterPracticeArea,
      matterPriority,
      matterClient,
    ]
  );

  const upcomingReport = useMemo(
    () =>
      calculateUpcomingCourtDates({
        matters: scopedData.matters,
        deadlines: scopedData.deadlines,
        clients: scopedData.clients,
        horizonDays,
        selectedAdvocate,
        filters: {
          urgency: upcomingUrgency,
          eventType: upcomingType,
          priority: upcomingPriority,
          clientName: upcomingClient,
        },
      }),
    [
      scopedData,
      horizonDays,
      selectedAdvocate,
      upcomingUrgency,
      upcomingType,
      upcomingPriority,
      upcomingClient,
    ]
  );

  const wipReport = useMemo(() => {
    if (!canAccessBilling) return null;
    return calculateUnbilledTimeWip({
      timeEntries: scopedData.timeEntries,
      matters: scopedData.matters,
      range: resolvedRange,
      selectedAdvocate,
      filters: {
        matterKey: wipMatterKey,
        clientName: wipClient,
        activityType: wipActivityType,
      },
    });
  }, [
    canAccessBilling,
    scopedData,
    resolvedRange,
    selectedAdvocate,
    wipMatterKey,
    wipClient,
    wipActivityType,
  ]);

  const activeHasData = useMemo(() => {
    if (isSelectedReportLocked) return false;
    switch (selectedReport) {
      case 'fees_billed_vs_collected':
        return Boolean(billingReport?.hasData);
      case 'aged_receivables':
        return Boolean(agingReport?.hasData);
      case 'matter_status_overview':
        return matterOverviewReport.hasData;
      case 'upcoming_court_dates':
        return upcomingReport.hasData;
      case 'unbilled_time_wip':
        return Boolean(wipReport?.hasData);
    }
  }, [
    isSelectedReportLocked,
    selectedReport,
    billingReport,
    agingReport,
    matterOverviewReport,
    upcomingReport,
    wipReport,
  ]);

  const activeReportFilterCount = useMemo(() => {
    const count = (vals: string[]) => vals.filter((v) => v !== 'all').length;
    switch (selectedReport) {
      case 'fees_billed_vs_collected':
        return count([billingClient, billingInvoiceStatus, billingPaymentMethod]);
      case 'aged_receivables':
        return count([agingClient, agingBucket, agingInvoiceStatus]);
      case 'matter_status_overview':
        return count([matterStatusFilter, matterPracticeArea, matterPriority, matterClient]);
      case 'upcoming_court_dates':
        return count([upcomingUrgency, upcomingType, upcomingPriority, upcomingClient]);
      case 'unbilled_time_wip':
        return count([wipMatterKey, wipClient, wipActivityType]);
    }
  }, [
    selectedReport,
    billingClient,
    billingInvoiceStatus,
    billingPaymentMethod,
    agingClient,
    agingBucket,
    agingInvoiceStatus,
    matterStatusFilter,
    matterPracticeArea,
    matterPriority,
    matterClient,
    upcomingUrgency,
    upcomingType,
    upcomingPriority,
    upcomingClient,
    wipMatterKey,
    wipClient,
    wipActivityType,
  ]);

  const hasNonDefaultFilters =
    datePreset !== 'this_year' || selectedAdvocateId !== 'all' || activeReportFilterCount > 0;

  const handleClearReportFilters = () => {
    switch (selectedReport) {
      case 'fees_billed_vs_collected':
        setBillingClient('all');
        setBillingInvoiceStatus('all');
        setBillingPaymentMethod('all');
        break;
      case 'aged_receivables':
        setAgingClient('all');
        setAgingBucket('all');
        setAgingInvoiceStatus('all');
        break;
      case 'matter_status_overview':
        setMatterStatusFilter('all');
        setMatterPracticeArea('all');
        setMatterPriority('all');
        setMatterClient('all');
        break;
      case 'upcoming_court_dates':
        setUpcomingUrgency('all');
        setUpcomingType('all');
        setUpcomingPriority('all');
        setUpcomingClient('all');
        break;
      case 'unbilled_time_wip':
        setWipMatterKey('all');
        setWipClient('all');
        setWipActivityType('all');
        break;
    }
  };

  const handleResetFilters = () => {
    setDatePreset('this_year');
    setSelectedAdvocateId('all');
    handleClearReportFilters();
    if (selectedReport === 'upcoming_court_dates') {
      setHorizonDays(30);
    }
  };

  const toggleClientExpanded = (clientKey: string) => {
    setExpandedClientKeys((prev) => ({ ...prev, [clientKey]: !prev[clientKey] }));
  };

  const handleExpandAllClients = (expand: boolean) => {
    if (!agingReport) return;
    const next: Record<string, boolean> = {};
    if (expand) {
      agingReport.clients.forEach((c) => {
        next[c.clientKey] = true;
      });
    }
    setExpandedClientKeys(next);
  };

  const allClientsExpanded =
    Boolean(agingReport && agingReport.clients.length > 0) &&
    Boolean(agingReport?.clients.every((c) => expandedClientKeys[c.clientKey]));

  const buildCurrentExportDataset = (): ExportDataset | null => {
    if (isSelectedReportLocked || !activeHasData) return null;
    const scopeParts: string[] = [selectedAdvocate ? selectedAdvocate.name : 'All Advocates'];
    if (selectedReport === 'fees_billed_vs_collected') {
      if (billingClient !== 'all') scopeParts.push(`Client: ${billingClient}`);
      if (billingInvoiceStatus !== 'all') scopeParts.push(`Status: ${billingInvoiceStatus}`);
      if (billingPaymentMethod !== 'all') scopeParts.push(`Method: ${billingPaymentMethod}`);
    } else if (selectedReport === 'aged_receivables') {
      if (agingClient !== 'all') scopeParts.push(`Client: ${agingClient}`);
      if (agingBucket !== 'all') {
        const label =
          AGING_BUCKET_FILTER_OPTIONS.find((o) => o.value === agingBucket)?.label ?? agingBucket;
        scopeParts.push(`Bucket: ${label}`);
      }
      if (agingInvoiceStatus !== 'all') scopeParts.push(`Status: ${agingInvoiceStatus}`);
    } else if (selectedReport === 'matter_status_overview') {
      if (matterStatusFilter !== 'all') {
        const label =
          matterStatusOptions.find((o) => o.value === matterStatusFilter)?.label ??
          matterStatusFilter;
        scopeParts.push(`Status: ${label}`);
      }
      if (matterPracticeArea !== 'all') scopeParts.push(`Area: ${matterPracticeArea}`);
      if (matterPriority !== 'all') scopeParts.push(`Priority: ${matterPriority}`);
      if (matterClient !== 'all') scopeParts.push(`Client: ${matterClient}`);
    } else if (selectedReport === 'upcoming_court_dates') {
      if (upcomingUrgency !== 'all') {
        const label =
          UPCOMING_URGENCY_OPTIONS.find((o) => o.value === upcomingUrgency)?.label ??
          upcomingUrgency;
        scopeParts.push(`Urgency: ${label}`);
      }
      if (upcomingType !== 'all') scopeParts.push(`Type: ${upcomingType}`);
      if (upcomingPriority !== 'all') scopeParts.push(`Priority: ${upcomingPriority}`);
      if (upcomingClient !== 'all') scopeParts.push(`Client: ${upcomingClient}`);
    } else if (selectedReport === 'unbilled_time_wip') {
      if (wipMatterKey !== 'all') {
        const label = wipMatterOptions.find((o) => o.value === wipMatterKey)?.label ?? wipMatterKey;
        scopeParts.push(`Matter: ${label}`);
      }
      if (wipClient !== 'all') scopeParts.push(`Client: ${wipClient}`);
      if (wipActivityType !== 'all') scopeParts.push(`Activity: ${wipActivityType}`);
    }
    const advocateLabel = scopeParts.join(' | ');

    switch (selectedReport) {
      case 'fees_billed_vs_collected': {
        if (!billingReport) return null;
        return {
          title: 'Fees Billed vs Collected',
          slug: 'fees-billed-vs-collected',
          orientation: 'portrait',
          dateRangeText: resolvedRange.label,
          filterText: advocateLabel,
          summaryItems: [
            { label: 'Total Billed', value: formatKES(billingReport.totalBilled) },
            { label: 'Total Collected', value: formatKES(billingReport.totalCollected) },
            { label: 'Collection Rate', value: formatPercent(billingReport.collectionRate) },
            { label: 'Outstanding', value: formatKES(billingReport.outstanding) },
          ],
          columns: [
            { header: 'Month', weight: 2.2 },
            { header: 'Billed', align: 'right', weight: 1.6 },
            { header: 'Collected', align: 'right', weight: 1.6 },
            { header: 'Difference', align: 'right', weight: 1.6 },
          ],
          rows: billingReport.months.map((m) => [
            m.label,
            formatKES(m.billed),
            formatKES(m.collected),
            formatKES(m.difference),
          ]),
          footerRow: [
            'Total',
            formatKES(billingReport.totalBilled),
            formatKES(billingReport.totalCollected),
            formatKES(billingReport.netDifference),
          ],
        };
      }

      case 'aged_receivables': {
        if (!agingReport) return null;
        const rows: string[][] = [];
        agingReport.clients.forEach((client) => {
          client.invoices.forEach((inv) => {
            rows.push([
              client.clientName,
              inv.invoiceNumber,
              inv.matterRef !== '-' ? `${inv.matterRef} - ${inv.matterTitle}` : inv.matterTitle,
              inv.dueDate,
              inv.daysOverdue > 0 ? String(inv.daysOverdue) : '0',
              inv.bucketLabel,
              formatKES(inv.balanceKES),
            ]);
          });
        });
        return {
          title: 'Aged Receivables',
          slug: 'aged-receivables',
          orientation: 'landscape',
          dateRangeText: `As of ${agingReport.asOfLabel}`,
          filterText: advocateLabel,
          summaryItems: [
            { label: 'Total Open', value: formatKES(agingReport.totalOutstanding) },
            ...agingReport.buckets.map((b) => ({
              label: b.label,
              value: formatKES(b.amount),
            })),
          ],
          columns: [
            { header: 'Client', weight: 2.1 },
            { header: 'Invoice No.', weight: 1.3 },
            { header: 'Matter', weight: 2.8 },
            { header: 'Due Date', weight: 1.2 },
            { header: 'Days Overdue', align: 'right', weight: 1.0 },
            { header: 'Aging Bucket', weight: 1.1 },
            { header: 'Balance', align: 'right', weight: 1.4 },
          ],
          rows,
          footerRow: [
            `Total (${agingReport.invoiceCount} invoices)`,
            '',
            '',
            '',
            '',
            '',
            formatKES(agingReport.totalOutstanding),
          ],
        };
      }

      case 'matter_status_overview': {
        return {
          title: 'Matter Status Overview',
          slug: 'matter-status-overview',
          orientation: 'landscape',
          dateRangeText: resolvedRange.label,
          filterText: advocateLabel,
          summaryItems: [
            { label: 'Total Active', value: String(matterOverviewReport.totalActive) },
            { label: 'In Court', value: String(matterOverviewReport.inCourt) },
            { label: 'New This Period', value: String(matterOverviewReport.newThisPeriod) },
            {
              label: 'Closed / Archived',
              value: String(matterOverviewReport.closedOrArchivedThisPeriod),
            },
          ],
          columns: [
            { header: 'Reference', weight: 1.7 },
            { header: 'Title', weight: 2.6 },
            { header: 'Client', weight: 1.9 },
            { header: 'Advocate', weight: 1.6 },
            { header: 'Status', weight: 1.5 },
            { header: 'Priority', weight: 0.9 },
            { header: 'Next Court Date', weight: 1.2 },
          ],
          rows: matterOverviewReport.rows.map((r) => [
            r.referenceNumber,
            r.title,
            r.clientName,
            r.advocateName,
            r.status,
            r.priority,
            r.nextCourtDate,
          ]),
        };
      }

      case 'upcoming_court_dates': {
        const urgentRowIndices = new Set<number>();
        const rows = upcomingReport.rows.map((r, idx) => {
          if (r.isOverdue || r.isDueWithin48Hours) urgentRowIndices.add(idx);
          const dateCell =
            r.timeDisplay !== '-' ? `${r.dateDisplay} (${r.timeDisplay})` : r.dateDisplay;
          const urgencyTag = r.isOverdue
            ? ' [OVERDUE]'
            : r.isDueWithin48Hours
            ? ' [WITHIN 48H]'
            : '';
          return [
            `${dateCell}${urgencyTag}`,
            r.type,
            r.matterRef !== '-' ? `${r.matterRef} - ${r.matterTitle}` : r.matterTitle,
            r.clientName,
            r.advocateName,
            r.purpose,
          ];
        });
        return {
          title: 'Upcoming Court Dates & Deadlines',
          slug: 'upcoming-court-dates',
          orientation: 'landscape',
          dateRangeText: `Overdue & Next ${horizonDays} Days`,
          filterText: advocateLabel,
          summaryItems: [
            { label: 'Total Scheduled', value: String(upcomingReport.total) },
            { label: 'Overdue', value: String(upcomingReport.overdueCount) },
            { label: 'Due Within 48h', value: String(upcomingReport.dueWithin48HoursCount) },
            { label: 'Court Dates', value: String(upcomingReport.courtDatesCount) },
          ],
          columns: [
            { header: 'Date', weight: 1.8 },
            { header: 'Type', weight: 1.2 },
            { header: 'Matter', weight: 2.5 },
            { header: 'Client', weight: 1.7 },
            { header: 'Advocate', weight: 1.5 },
            { header: 'Purpose', weight: 2.3 },
          ],
          rows,
          urgentRowIndices,
        };
      }

      case 'unbilled_time_wip': {
        if (!wipReport) return null;
        if (wipGrouping === 'advocate') {
          return {
            title: 'Unbilled Time (WIP) - By Advocate',
            slug: 'unbilled-time-wip-advocate',
            orientation: 'portrait',
            dateRangeText: resolvedRange.label,
            filterText: advocateLabel,
            summaryItems: [
              { label: 'Total Unbilled Hours', value: formatHours(wipReport.totalHours) },
              { label: 'Total Unbilled Value', value: formatKES(wipReport.totalValueKES) },
              { label: 'Matters with WIP', value: String(wipReport.mattersWithWipCount) },
            ],
            columns: [
              { header: 'Advocate', weight: 2.5 },
              { header: 'Matters', align: 'right', weight: 1.0 },
              { header: 'Hours', align: 'right', weight: 1.2 },
              { header: 'Value', align: 'right', weight: 1.6 },
              { header: 'Oldest Entry', weight: 1.4 },
            ],
            rows: wipReport.byAdvocate.map((r) => [
              r.advocateName,
              String(r.mattersCount),
              formatHours(r.hours),
              formatKES(r.valueKES),
              r.oldestEntryDate,
            ]),
            footerRow: [
              'Total',
              String(wipReport.mattersWithWipCount),
              formatHours(wipReport.totalHours),
              formatKES(wipReport.totalValueKES),
              '',
            ],
          };
        }

        const isByMatter = wipGrouping === 'matter';
        return {
          title: isByMatter ? 'Unbilled Time (WIP) - By Matter' : 'Unbilled Time (WIP)',
          slug: 'unbilled-time-wip',
          orientation: 'landscape',
          dateRangeText: resolvedRange.label,
          filterText: advocateLabel,
          summaryItems: [
            { label: 'Total Unbilled Hours', value: formatHours(wipReport.totalHours) },
            { label: 'Total Unbilled Value', value: formatKES(wipReport.totalValueKES) },
            { label: 'Matters with WIP', value: String(wipReport.mattersWithWipCount) },
          ],
          columns: [
            { header: 'Matter', weight: 3.1 },
            { header: isByMatter ? 'Advocates' : 'Advocate', weight: 1.9 },
            { header: 'Hours', align: 'right', weight: 1.1 },
            { header: 'Value', align: 'right', weight: 1.5 },
            { header: 'Oldest Entry Date', weight: 1.4 },
          ],
          rows: isByMatter
            ? wipReport.byMatter.map((r) => [
                r.matterRef !== '-' ? `${r.matterRef} - ${r.matterTitle}` : r.matterTitle,
                r.advocateSummary,
                formatHours(r.hours),
                formatKES(r.valueKES),
                r.oldestEntryDate,
              ])
            : wipReport.byMatterAndAdvocate.map((r) => [
                r.matterRef !== '-' ? `${r.matterRef} - ${r.matterTitle}` : r.matterTitle,
                r.advocateName,
                formatHours(r.hours),
                formatKES(r.valueKES),
                r.oldestEntryDate,
              ]),
          footerRow: [
            'Total',
            '',
            formatHours(wipReport.totalHours),
            formatKES(wipReport.totalValueKES),
            '',
          ],
        };
      }
    }
  };

  const handleExportCsv = () => {
    if (!canExportReports || isSelectedReportLocked) return;
    const dataset = buildCurrentExportDataset();
    if (!dataset) return;
    const settings = loadChambersSettings();
    const firmName = settings?.firmName || 'Muthoni Ahago Advocates';
    downloadCsvFile(dataset, firmName, new Date());
  };

  const handleExportPdf = () => {
    if (!canExportReports || isSelectedReportLocked) return;
    const dataset = buildCurrentExportDataset();
    if (!dataset) return;
    const settings = loadChambersSettings();
    const firmName = settings?.firmName || 'Muthoni Ahago Advocates';
    downloadPdfFile(dataset, firmName, settings?.brandNavyColor, new Date());
  };

  const practiceChartHeightClass =
    matterOverviewReport.byPracticeArea.length >= 7
      ? 'h-96'
      : matterOverviewReport.byPracticeArea.length >= 5
      ? 'h-80'
      : 'h-64';

  const wipChartHeightClass =
    (wipReport?.top10Matters.length ?? 0) >= 8
      ? 'h-96'
      : (wipReport?.top10Matters.length ?? 0) >= 5
      ? 'h-80'
      : 'h-64';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0b1f2d] text-amber-400 shadow-2xs">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-slate-900">
              Reports
            </h1>
            <p className="text-sm text-slate-500">
              {scopedData.canViewAll
                ? 'Financial and practice performance reports across firm records.'
                : 'Practice and billing reports scoped to the matters visible to your account.'}
            </p>
          </div>
        </div>

        {canExportReports && !isSelectedReportLocked && (
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!activeHasData || isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!activeHasData || isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b1f2d] px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#132f44] disabled:cursor-not-allowed disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4 text-amber-400" />
              Export PDF
            </button>
          </div>
        )}
      </div>

      {/* Mobile Report Selector */}
      <div className="lg:hidden rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <label
          htmlFor="mobile-report-select"
          className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
        >
          Select Report
        </label>
        <div className="relative">
          <select
            id="mobile-report-select"
            value={selectedReport}
            onChange={(e) => setSelectedReport(e.target.value as ReportId)}
            className="w-full appearance-none rounded-lg border border-slate-300 bg-slate-50 py-2.5 pl-3 pr-9 text-sm font-medium text-slate-900 focus:border-[#0b1f2d] focus:bg-white focus:outline-none"
          >
            {REPORT_DEFINITIONS.map((def) => {
              const locked = def.requiresBilling && !canAccessBilling;
              return (
                <option key={def.id} value={def.id}>
                  {def.title}
                  {locked ? ' (Billing access required)' : ''}
                </option>
              );
            })}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        </div>
      </div>

      {/* Main Split Layout: Desktop Report List + Active Report Body */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Desktop Report Selector Rail */}
        <aside className="hidden lg:block w-64 shrink-0 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
          <p className="px-2.5 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Reports
          </p>
          <nav className="space-y-1" aria-label="Report selection">
            {REPORT_DEFINITIONS.map((def) => {
              const Icon = def.icon;
              const isActive = def.id === selectedReport;
              const locked = def.requiresBilling && !canAccessBilling;
              return (
                <button
                  key={def.id}
                  type="button"
                  onClick={() => setSelectedReport(def.id)}
                  className={`group flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#0b1f2d] text-white shadow-2xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      isActive
                        ? 'text-amber-400'
                        : locked
                        ? 'text-slate-400'
                        : 'text-slate-500 group-hover:text-slate-800'
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-1.5 text-xs font-semibold leading-snug">
                      <span className="truncate">{def.shortTitle}</span>
                      {locked && (
                        <Lock
                          className={`h-3 w-3 shrink-0 ${
                            isActive ? 'text-slate-300' : 'text-slate-400'
                          }`}
                          aria-label="Requires billing access"
                        />
                      )}
                    </span>
                    <span
                      className={`mt-0.5 block text-[11px] leading-tight ${
                        isActive ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {def.category}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Report Workspace */}
        <section className="flex-1 min-w-0 w-full space-y-5">
          {/* Selected Report Heading & Global Filters */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{activeReportDef.title}</h2>
                <p className="text-xs text-slate-500">{activeReportDef.description}</p>
              </div>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {selectedReport === 'upcoming_court_dates'
                  ? `Overdue & next ${horizonDays} days`
                  : selectedReport === 'aged_receivables' && agingReport
                  ? `Aged as of ${agingReport.asOfLabel}`
                  : resolvedRange.label}
              </span>
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-100 pt-3.5 xl:flex-row xl:items-center xl:justify-between">
              {/* Date Range Filter */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 mr-1">
                  <Calendar className="h-3.5 w-3.5" />
                  Date range
                </span>
                <div
                  className={`inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 ${
                    selectedReport === 'upcoming_court_dates' ? 'opacity-60' : ''
                  }`}
                >
                  {DATE_PRESET_OPTIONS.map((opt) => {
                    const active = datePreset === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDatePreset(opt.id)}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {datePreset === 'custom' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="date"
                      aria-label="Start date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0b1f2d] focus:outline-none"
                    />
                    <span className="text-xs text-slate-400">to</span>
                    <input
                      type="date"
                      aria-label="End date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0b1f2d] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Advocate Filter */}
              <div className="flex items-center gap-2">
                <label
                  htmlFor="report-advocate-filter"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 shrink-0"
                >
                  <Filter className="h-3.5 w-3.5" />
                  Advocate
                </label>
                <div className="relative min-w-44 flex-1 sm:flex-initial">
                  <select
                    id="report-advocate-filter"
                    value={selectedAdvocateId}
                    onChange={(e) => setSelectedAdvocateId(e.target.value)}
                    className="w-full appearance-none rounded-lg border border-slate-300 bg-white py-1.5 pl-3 pr-8 text-xs font-medium text-slate-800 focus:border-[#0b1f2d] focus:outline-none"
                  >
                    <option value="all">All Advocates</option>
                    {advocateOptions.map((adv) => (
                      <option key={adv.id} value={adv.id}>
                        {adv.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                </div>
              </div>
            </div>

            {selectedReport === 'upcoming_court_dates' && (
              <div className="flex flex-col gap-2.5 rounded-lg bg-slate-50 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between border border-slate-200/70">
                <span className="text-xs text-slate-600">
                  Upcoming lookahead window (overdue open items are always included):
                </span>
                <div className="inline-flex items-center gap-1 rounded-lg bg-white p-1 border border-slate-200 self-start sm:self-auto">
                  {HORIZON_OPTIONS.map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setHorizonDays(days)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        horizonDays === days
                          ? 'bg-[#0b1f2d] text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      Next {days} days
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Report-Specific Filters */}
            {!isSelectedReportLocked && (
              <div className="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3.5">
                {selectedReport === 'matter_status_overview' && (
                  <>
                    <FilterSelect
                      id="filter-matter-status"
                      label="Status"
                      value={matterStatusFilter}
                      onChange={setMatterStatusFilter}
                      options={matterStatusOptions}
                      allLabel="All Statuses"
                    />
                    <FilterSelect
                      id="filter-matter-practice-area"
                      label="Practice Area"
                      value={matterPracticeArea}
                      onChange={setMatterPracticeArea}
                      options={practiceAreaOptions}
                      allLabel="All Practice Areas"
                    />
                    <FilterSelect
                      id="filter-matter-priority"
                      label="Priority"
                      value={matterPriority}
                      onChange={setMatterPriority}
                      options={matterPriorityOptions}
                      allLabel="All Priorities"
                    />
                    <FilterSelect
                      id="filter-matter-client"
                      label="Client"
                      value={matterClient}
                      onChange={setMatterClient}
                      options={matterClientOptions}
                      allLabel="All Clients"
                    />
                  </>
                )}

                {selectedReport === 'fees_billed_vs_collected' && (
                  <>
                    <FilterSelect
                      id="filter-billing-client"
                      label="Client"
                      value={billingClient}
                      onChange={setBillingClient}
                      options={billingClientOptions}
                      allLabel="All Clients"
                    />
                    <FilterSelect
                      id="filter-billing-invoice-status"
                      label="Invoice Status"
                      value={billingInvoiceStatus}
                      onChange={setBillingInvoiceStatus}
                      options={billingInvoiceStatusOptions}
                      allLabel="All Statuses"
                    />
                    <FilterSelect
                      id="filter-billing-payment-method"
                      label="Payment Method"
                      value={billingPaymentMethod}
                      onChange={setBillingPaymentMethod}
                      options={paymentMethodOptions}
                      allLabel="All Methods"
                    />
                  </>
                )}

                {selectedReport === 'aged_receivables' && (
                  <>
                    <FilterSelect
                      id="filter-aging-client"
                      label="Client"
                      value={agingClient}
                      onChange={setAgingClient}
                      options={agingClientOptions}
                      allLabel="All Clients"
                    />
                    <FilterSelect
                      id="filter-aging-bucket"
                      label="Aging Bucket"
                      value={agingBucket}
                      onChange={(val) => setAgingBucket(val as AgingBucketFilter)}
                      options={AGING_BUCKET_FILTER_OPTIONS}
                      allLabel="All Buckets"
                    />
                    <FilterSelect
                      id="filter-aging-invoice-status"
                      label="Invoice Status"
                      value={agingInvoiceStatus}
                      onChange={setAgingInvoiceStatus}
                      options={agingInvoiceStatusOptions}
                      allLabel="All Open Statuses"
                    />
                  </>
                )}

                {selectedReport === 'upcoming_court_dates' && (
                  <>
                    <FilterSelect
                      id="filter-upcoming-urgency"
                      label="Urgency"
                      value={upcomingUrgency}
                      onChange={(val) => setUpcomingUrgency(val as UpcomingUrgencyFilter)}
                      options={UPCOMING_URGENCY_OPTIONS}
                      allLabel="All Items"
                    />
                    <FilterSelect
                      id="filter-upcoming-type"
                      label="Type"
                      value={upcomingType}
                      onChange={setUpcomingType}
                      options={upcomingTypeOptions}
                      allLabel="All Types"
                    />
                    <FilterSelect
                      id="filter-upcoming-priority"
                      label="Priority"
                      value={upcomingPriority}
                      onChange={setUpcomingPriority}
                      options={upcomingPriorityOptions}
                      allLabel="All Priorities"
                    />
                    <FilterSelect
                      id="filter-upcoming-client"
                      label="Client"
                      value={upcomingClient}
                      onChange={setUpcomingClient}
                      options={matterClientOptions}
                      allLabel="All Clients"
                    />
                  </>
                )}

                {selectedReport === 'unbilled_time_wip' && (
                  <>
                    <FilterSelect
                      id="filter-wip-matter"
                      label="Matter"
                      value={wipMatterKey}
                      onChange={setWipMatterKey}
                      options={wipMatterOptions}
                      allLabel="All Matters"
                    />
                    <FilterSelect
                      id="filter-wip-client"
                      label="Client"
                      value={wipClient}
                      onChange={setWipClient}
                      options={matterClientOptions}
                      allLabel="All Clients"
                    />
                    <FilterSelect
                      id="filter-wip-activity"
                      label="Activity Type"
                      value={wipActivityType}
                      onChange={setWipActivityType}
                      options={wipActivityOptions}
                      allLabel="All Activities"
                    />
                  </>
                )}

                {activeReportFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearReportFilters}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    Clear filters ({activeReportFilterCount})
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Access Restriction for Financial Reports */}
          {isSelectedReportLocked ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center shadow-2xs">
              <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                <Lock className="h-5 w-5" />
              </div>
              <h3 className="text-base font-semibold text-slate-900">{activeReportDef.title}</h3>
              <p className="mt-1.5 text-sm text-slate-600">
                You need billing access to view this report.
              </p>
              <button
                type="button"
                onClick={() => setSelectedReport('matter_status_overview')}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#0b1f2d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132f44] transition-colors cursor-pointer"
              >
                View Matter Status Overview
              </button>
            </div>
          ) : isLoading && !activeHasData ? (
            <ReportLoadingSkeleton />
          ) : (
            <>
              {/* REPORT 1: FEES BILLED VS COLLECTED */}
              {selectedReport === 'fees_billed_vs_collected' && billingReport && (
                billingReport.hasData ? (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Total Billed</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                          {formatKES(billingReport.totalBilled)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {billingReport.invoiceCount}{' '}
                          {billingReport.invoiceCount === 1 ? 'fee note' : 'fee notes'} issued
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Total Collected</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-teal-700 tabular-nums">
                          {formatKES(billingReport.totalCollected)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {billingReport.paymentCount}{' '}
                          {billingReport.paymentCount === 1 ? 'receipt' : 'receipts'} recorded
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Collection Rate</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                          {formatPercent(billingReport.collectionRate)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">Collected vs billed in period</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Outstanding</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-amber-700 tabular-nums">
                          {formatKES(billingReport.outstanding)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {billingReport.netDifference < 0
                            ? `Includes ${formatKES(Math.abs(billingReport.netDifference))} prior-period receipts`
                            : 'Uncollected portion of period billing'}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Monthly Comparison (KES)
                        </h3>
                        <div className="flex items-center gap-4 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-xs bg-[#0b1f2d]" />
                            Billed
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" />
                            Collected
                          </span>
                        </div>
                      </div>
                      <div className="h-72 sm:h-80 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={billingReport.months}
                            margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                            <XAxis
                              dataKey="label"
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              axisLine={{ stroke: '#cbd5e1' }}
                              tickLine={false}
                            />
                            <YAxis
                              tickFormatter={(val) => formatCompactKES(val)}
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              axisLine={false}
                              tickLine={false}
                              width={76}
                            />
                            <Tooltip content={<BillingChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
                            <Bar dataKey="billed" name="Billed" fill="#0b1f2d" radius={[4, 4, 0, 0]} maxBarSize={36} />
                            <Bar dataKey="collected" name="Collected" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={36} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                      <div className="border-b border-slate-100 px-5 py-3.5">
                        <h3 className="text-sm font-semibold text-slate-900">Monthly Breakdown</h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[540px] text-left text-sm">
                          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                            <tr>
                              <th className="px-5 py-3">Month</th>
                              <th className="px-5 py-3 text-right">Billed</th>
                              <th className="px-5 py-3 text-right">Collected</th>
                              <th className="px-5 py-3 text-right">Difference</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-slate-700">
                            {billingReport.months.map((row) => (
                              <tr key={row.monthKey} className="hover:bg-slate-50/70">
                                <td className="px-5 py-3 font-medium text-slate-900">{row.label}</td>
                                <td className="px-5 py-3 text-right tabular-nums">
                                  {formatKES(row.billed)}
                                </td>
                                <td className="px-5 py-3 text-right tabular-nums text-teal-700">
                                  {formatKES(row.collected)}
                                </td>
                                <td
                                  className={`px-5 py-3 text-right font-medium tabular-nums ${
                                    row.difference > 0
                                      ? 'text-amber-700'
                                      : row.difference < 0
                                      ? 'text-teal-700'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {formatKES(row.difference)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot className="bg-slate-50 font-semibold text-slate-900 border-t border-slate-200">
                            <tr>
                              <td className="px-5 py-3">Total</td>
                              <td className="px-5 py-3 text-right tabular-nums">
                                {formatKES(billingReport.totalBilled)}
                              </td>
                              <td className="px-5 py-3 text-right tabular-nums text-teal-800">
                                {formatKES(billingReport.totalCollected)}
                              </td>
                              <td className="px-5 py-3 text-right tabular-nums">
                                {formatKES(billingReport.netDifference)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : (
                  <EmptyReportState
                    icon={TrendingUp}
                    title="No billing or payment activity"
                    description={`No active fee notes or payment receipts were recorded between ${resolvedRange.label}${selectedAdvocate ? ` for ${selectedAdvocate.name}` : ''}.`}
                    canReset={hasNonDefaultFilters}
                    onReset={handleResetFilters}
                  />
                )
              )}

              {/* REPORT 2: AGED RECEIVABLES */}
              {selectedReport === 'aged_receivables' && agingReport && (
                agingReport.hasData ? (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
                      <div className="rounded-xl bg-[#0b1f2d] p-4 text-white shadow-2xs">
                        <p className="text-[11px] font-medium text-slate-300">Total Open</p>
                        <p className="mt-1.5 text-lg font-bold tracking-tight tabular-nums">
                          {formatKES(agingReport.totalOutstanding)}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-300">
                          {agingReport.invoiceCount}{' '}
                          {agingReport.invoiceCount === 1 ? 'invoice' : 'invoices'}
                        </p>
                      </div>
                      {agingReport.buckets.map((bucket) => (
                        <div
                          key={bucket.key}
                          className={`rounded-xl border border-slate-200 border-t-4 ${getBucketAccentClass(bucket.key)} bg-white p-4 shadow-2xs`}
                        >
                          <p className="text-[11px] font-medium text-slate-500">{bucket.label}</p>
                          <p className="mt-1.5 text-lg font-bold tracking-tight text-slate-900 tabular-nums">
                            {formatKES(bucket.amount)}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            {bucket.count} {bucket.count === 1 ? 'invoice' : 'invoices'}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                      <div className="mb-4 flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Outstanding Balance by Aging Bucket
                        </h3>
                        <span className="text-xs text-slate-500">
                          Excludes cancelled, voided & paid invoices
                        </span>
                      </div>
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={agingReport.buckets}
                            margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                            <XAxis
                              dataKey="label"
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              axisLine={{ stroke: '#cbd5e1' }}
                              tickLine={false}
                            />
                            <YAxis
                              tickFormatter={(val) => formatCompactKES(val)}
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              axisLine={false}
                              tickLine={false}
                              width={76}
                            />
                            <Tooltip content={<AgingChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
                            <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={56}>
                              {agingReport.buckets.map((bucket) => (
                                <Cell key={bucket.key} fill={bucket.color} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            Receivables by Client
                          </h3>
                          <p className="text-xs text-slate-500">
                            Select a client row to inspect individual unpaid fee notes.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleExpandAllClients(!allClientsExpanded)}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          {allClientsExpanded ? 'Collapse all' : 'Expand all'}
                        </button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[780px] text-left text-sm">
                          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                            <tr>
                              <th className="px-5 py-3">Client</th>
                              {AGING_BUCKET_META.map((b) => (
                                <th key={b.key} className="px-3 py-3 text-right">
                                  {b.label}
                                </th>
                              ))}
                              <th className="px-5 py-3 text-right">Total Balance</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {agingReport.clients.map((client) => {
                              const isExpanded = Boolean(expandedClientKeys[client.clientKey]);
                              return (
                                <React.Fragment key={client.clientKey}>
                                  <tr
                                    onClick={() => toggleClientExpanded(client.clientKey)}
                                    className="cursor-pointer hover:bg-slate-50/90 transition-colors"
                                  >
                                    <td className="px-5 py-3.5">
                                      <div className="flex items-center gap-2">
                                        {isExpanded ? (
                                          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                                        ) : (
                                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                                        )}
                                        <div>
                                          <p className="font-semibold text-slate-900">
                                            {client.clientName}
                                          </p>
                                          <p className="text-xs text-slate-500">
                                            {client.invoiceCount}{' '}
                                            {client.invoiceCount === 1 ? 'invoice' : 'invoices'}
                                          </p>
                                        </div>
                                      </div>
                                    </td>
                                    {AGING_BUCKET_META.map((b) => {
                                      const val = client.bucketTotals[b.key];
                                      return (
                                        <td
                                          key={b.key}
                                          className={`px-3 py-3.5 text-right text-xs tabular-nums ${
                                            val > 0
                                              ? b.key === '90_plus'
                                                ? 'font-semibold text-red-700'
                                                : 'text-slate-800'
                                              : 'text-slate-300'
                                          }`}
                                        >
                                          {val > 0 ? formatKES(val) : '-'}
                                        </td>
                                      );
                                    })}
                                    <td className="px-5 py-3.5 text-right font-semibold text-slate-900 tabular-nums">
                                      {formatKES(client.totalBalance)}
                                    </td>
                                  </tr>
                                  {isExpanded && (
                                    <tr className="bg-slate-50/70">
                                      <td colSpan={7} className="px-5 pb-4 pt-1">
                                        <div className="ml-6 overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                          <table className="w-full min-w-[620px] text-left text-xs">
                                            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                              <tr>
                                                <th className="px-3.5 py-2.5">Invoice Number</th>
                                                <th className="px-3.5 py-2.5">Matter</th>
                                                <th className="px-3.5 py-2.5">Due Date</th>
                                                <th className="px-3.5 py-2.5 text-right">Days Overdue</th>
                                                <th className="px-3.5 py-2.5 text-right">Balance</th>
                                              </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                              {client.invoices.map((inv) => (
                                                <tr key={inv.id} className="hover:bg-slate-50/50">
                                                  <td className="px-3.5 py-2.5 font-mono font-medium text-slate-800">
                                                    {inv.invoiceNumber}
                                                  </td>
                                                  <td className="px-3.5 py-2.5 text-slate-700">
                                                    <span className="font-medium text-slate-900">
                                                      {inv.matterTitle}
                                                    </span>
                                                    {inv.matterRef !== '-' && (
                                                      <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                                                        ({inv.matterRef})
                                                      </span>
                                                    )}
                                                  </td>
                                                  <td className="px-3.5 py-2.5 text-slate-600 tabular-nums">
                                                    {inv.dueDate}
                                                  </td>
                                                  <td className="px-3.5 py-2.5 text-right">
                                                    <span
                                                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums ${getBucketBadgeClass(inv.bucket)}`}
                                                    >
                                                      {inv.daysOverdue > 0
                                                        ? `${inv.daysOverdue}d`
                                                        : 'Current'}
                                                    </span>
                                                  </td>
                                                  <td className="px-3.5 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                                                    {formatKES(inv.balanceKES)}
                                                  </td>
                                                </tr>
                                              ))}
                                            </tbody>
                                          </table>
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                          <tfoot className="bg-slate-50 font-semibold text-slate-900 border-t border-slate-200 text-xs">
                            <tr>
                              <td className="px-5 py-3">
                                Total ({agingReport.clientCount}{' '}
                                {agingReport.clientCount === 1 ? 'client' : 'clients'})
                              </td>
                              {agingReport.buckets.map((b) => (
                                <td key={b.key} className="px-3 py-3 text-right tabular-nums">
                                  {formatKES(b.amount)}
                                </td>
                              ))}
                              <td className="px-5 py-3 text-right text-sm tabular-nums">
                                {formatKES(agingReport.totalOutstanding)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : (
                  <EmptyReportState
                    icon={Clock}
                    title="No outstanding receivables"
                    description={`There are no open unpaid fee notes as of ${agingReport.asOfLabel}${selectedAdvocate ? ` for ${selectedAdvocate.name}` : ''}.`}
                    canReset={hasNonDefaultFilters}
                    onReset={handleResetFilters}
                  />
                )
              )}

              {/* REPORT 3: MATTER STATUS OVERVIEW */}
              {selectedReport === 'matter_status_overview' && (
                matterOverviewReport.hasData ? (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Total Active</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                          {matterOverviewReport.totalActive}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Of {matterOverviewReport.totalMatters} total matters
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">In Court</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-[#0b1f2d] tabular-nums">
                          {matterOverviewReport.inCourt}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">Active - In Court status</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">New This Period</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-[#0070ba] tabular-nums">
                          {matterOverviewReport.newThisPeriod}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">Lodged or created in range</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">
                          Closed or Archived
                        </p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-slate-700 tabular-nums">
                          {matterOverviewReport.closedOrArchivedThisPeriod}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">Within selected period</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                      {/* Donut by Status */}
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <h3 className="mb-4 text-sm font-semibold text-slate-900">
                          Matters by Status
                        </h3>
                        <div className="flex flex-col sm:flex-row items-center gap-4">
                          <div className="h-60 w-full sm:w-56 shrink-0">
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={matterOverviewReport.byStatus}
                                  dataKey="count"
                                  nameKey="label"
                                  cx="50%"
                                  cy="50%"
                                  innerRadius={56}
                                  outerRadius={88}
                                  paddingAngle={2}
                                >
                                  {matterOverviewReport.byStatus.map((entry) => (
                                    <Cell key={entry.key} fill={entry.color} />
                                  ))}
                                </Pie>
                                <Tooltip
                                  content={
                                    <CountChartTooltip
                                      unitSingular="matter"
                                      unitPlural="matters"
                                      total={matterOverviewReport.totalMatters}
                                    />
                                  }
                                />
                              </PieChart>
                            </ResponsiveContainer>
                          </div>
                          <ul className="w-full flex-1 space-y-2 text-xs">
                            {matterOverviewReport.byStatus.map((item) => {
                              const share =
                                matterOverviewReport.totalMatters > 0
                                  ? (item.count / matterOverviewReport.totalMatters) * 100
                                  : 0;
                              return (
                                <li
                                  key={item.key}
                                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50"
                                >
                                  <span className="flex items-center gap-2 min-w-0 text-slate-700">
                                    <span
                                      className={`h-2.5 w-2.5 shrink-0 rounded-xs ${getStatusDotClass(item.label)}`}
                                    />
                                    <span className="truncate font-medium">{item.label}</span>
                                  </span>
                                  <span className="shrink-0 tabular-nums text-slate-900 font-semibold">
                                    {item.count}{' '}
                                    <span className="font-normal text-slate-400">
                                      ({formatPercent(share)})
                                    </span>
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </div>

                      {/* Bar by Practice Area */}
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <h3 className="mb-4 text-sm font-semibold text-slate-900">
                          Matters by Practice Area
                        </h3>
                        <div className={`${practiceChartHeightClass} w-full`}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={matterOverviewReport.byPracticeArea}
                              layout="vertical"
                              margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                              <XAxis
                                type="number"
                                allowDecimals={false}
                                tick={{ fontSize: 11, fill: '#64748b' }}
                                axisLine={{ stroke: '#cbd5e1' }}
                                tickLine={false}
                              />
                              <YAxis
                                type="category"
                                dataKey="label"
                                width={132}
                                tick={{ fontSize: 11, fill: '#334155' }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <Tooltip
                                content={
                                  <CountChartTooltip
                                    unitSingular="matter"
                                    unitPlural="matters"
                                    total={matterOverviewReport.totalMatters}
                                  />
                                }
                                cursor={{ fill: '#f1f5f9' }}
                              />
                              <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={26}>
                                {matterOverviewReport.byPracticeArea.map((entry) => (
                                  <Cell key={entry.key} fill={entry.color} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    </div>

                    {/* Priority & Responsible Advocate Breakdowns */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <h3 className="mb-3 text-sm font-semibold text-slate-900">By Priority</h3>
                        <div className="divide-y divide-slate-100">
                          {matterOverviewReport.byPriority.map((item) => {
                            const share =
                              matterOverviewReport.totalMatters > 0
                                ? (item.count / matterOverviewReport.totalMatters) * 100
                                : 0;
                            return (
                              <div
                                key={item.key}
                                className="flex items-center justify-between py-2.5 text-xs"
                              >
                                <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                                  <span
                                    className={`h-2.5 w-2.5 rounded-xs ${getPriorityDotClass(item.label)}`}
                                  />
                                  {item.label}
                                </span>
                                <span className="tabular-nums font-semibold text-slate-900">
                                  {item.count}{' '}
                                  <span className="font-normal text-slate-400">
                                    ({formatPercent(share)})
                                  </span>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                          <Users className="h-4 w-4 text-slate-500" />
                          By Responsible Advocate
                        </h3>
                        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 pr-1">
                          {matterOverviewReport.byAdvocate.map((item) => {
                            const share =
                              matterOverviewReport.totalMatters > 0
                                ? (item.count / matterOverviewReport.totalMatters) * 100
                                : 0;
                            return (
                              <div
                                key={item.key}
                                className="flex items-center justify-between py-2.5 text-xs gap-3"
                              >
                                <span className="truncate font-medium text-slate-800">
                                  {item.label}
                                </span>
                                <span className="shrink-0 tabular-nums font-semibold text-slate-900">
                                  {item.count}{' '}
                                  <span className="font-normal text-slate-400">
                                    ({formatPercent(share)})
                                  </span>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Matters Table */}
                    <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                      <div className="border-b border-slate-100 px-5 py-3.5">
                        <h3 className="text-sm font-semibold text-slate-900">Matter Register</h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[820px] text-left text-xs sm:text-sm">
                          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                            <tr>
                              <th className="px-4 py-3">Reference</th>
                              <th className="px-4 py-3">Title</th>
                              <th className="px-4 py-3">Client</th>
                              <th className="px-4 py-3">Advocate</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-4 py-3">Priority</th>
                              <th className="px-4 py-3">Next Court Date</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-slate-700">
                            {matterOverviewReport.rows.map((row) => (
                              <tr key={row.id} className="hover:bg-slate-50/70">
                                <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                                  {row.referenceNumber}
                                </td>
                                <td className="px-4 py-3 font-medium text-slate-900 max-w-xs">
                                  <span className="line-clamp-2">{row.title}</span>
                                </td>
                                <td className="px-4 py-3 text-slate-700">{row.clientName}</td>
                                <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                                  {row.advocateName}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(row.status)}`}
                                  >
                                    {row.status}
                                  </span>
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${getPriorityBadgeClass(row.priority)}`}
                                  >
                                    {row.priority}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                                  {row.nextCourtDate}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : (
                  <EmptyReportState
                    icon={Briefcase}
                    title="No matters match these filters"
                    description={`There are no visible matters on or before ${formatDisplayDate(resolvedRange.end)}${selectedAdvocate ? ` assigned to ${selectedAdvocate.name}` : ''}.`}
                    canReset={hasNonDefaultFilters}
                    onReset={handleResetFilters}
                  />
                )
              )}

              {/* REPORT 4: UPCOMING COURT DATES AND DEADLINES */}
              {selectedReport === 'upcoming_court_dates' && (
                upcomingReport.hasData ? (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Total Items</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                          {upcomingReport.total}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Overdue & next {horizonDays} days
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Overdue</p>
                        <p
                          className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                            upcomingReport.overdueCount > 0 ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {upcomingReport.overdueCount}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">Past scheduled date</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Due Within 48 Hours</p>
                        <p
                          className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                            upcomingReport.dueWithin48HoursCount > 0
                              ? 'text-red-600'
                              : 'text-slate-900'
                          }`}
                        >
                          {upcomingReport.dueWithin48HoursCount}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">Immediate attention items</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Court Dates</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-[#0b1f2d] tabular-nums">
                          {upcomingReport.courtDatesCount}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Hearings, mentions & rulings
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                      <h3 className="mb-4 text-sm font-semibold text-slate-900">
                        Schedule Distribution
                      </h3>
                      <div className="h-60 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={upcomingReport.chartBuckets}
                            margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                            <XAxis
                              dataKey="label"
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              axisLine={{ stroke: '#cbd5e1' }}
                              tickLine={false}
                            />
                            <YAxis
                              allowDecimals={false}
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              axisLine={false}
                              tickLine={false}
                              width={36}
                            />
                            <Tooltip
                              content={
                                <CountChartTooltip unitSingular="item" unitPlural="items" />
                              }
                              cursor={{ fill: '#f1f5f9' }}
                            />
                            <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={52}>
                              {upcomingReport.chartBuckets.map((bucket) => (
                                <Cell key={bucket.key} fill={bucket.color} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Chronological Schedule
                        </h3>
                        <span className="inline-flex items-center gap-1.5 text-xs text-red-700">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Overdue and items due within 48 hours are highlighted in red
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[780px] text-left text-xs sm:text-sm">
                          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                            <tr>
                              <th className="px-4 py-3">Date</th>
                              <th className="px-4 py-3">Type</th>
                              <th className="px-4 py-3">Matter</th>
                              <th className="px-4 py-3">Client</th>
                              <th className="px-4 py-3">Advocate</th>
                              <th className="px-4 py-3">Purpose</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {upcomingReport.rows.map((row) => {
                              const rowClass = row.isOverdue
                                ? 'bg-red-50/90 hover:bg-red-100/70 text-red-950'
                                : row.isDueWithin48Hours
                                ? 'bg-red-50/55 hover:bg-red-100/50 text-red-950'
                                : 'hover:bg-slate-50/70 text-slate-700';
                              const borderCellClass = row.isOverdue
                                ? 'border-l-4 border-l-red-600'
                                : row.isDueWithin48Hours
                                ? 'border-l-4 border-l-red-400'
                                : 'border-l-4 border-l-transparent';

                              return (
                                <tr key={row.id} className={rowClass}>
                                  <td
                                    className={`px-4 py-3 whitespace-nowrap align-top ${borderCellClass}`}
                                  >
                                    <p
                                      className={`font-semibold tabular-nums ${
                                        row.isOverdue || row.isDueWithin48Hours
                                          ? 'text-red-800'
                                          : 'text-slate-900'
                                      }`}
                                    >
                                      {row.dateDisplay}
                                    </p>
                                    {row.timeDisplay !== '-' && (
                                      <p className="text-[11px] text-slate-500">{row.timeDisplay}</p>
                                    )}
                                    {row.isOverdue && (
                                      <span className="mt-1 inline-flex items-center rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                        {row.daysFromToday < 0
                                          ? `${Math.abs(row.daysFromToday)}d overdue`
                                          : 'Overdue'}
                                      </span>
                                    )}
                                    {!row.isOverdue && row.isDueWithin48Hours && (
                                      <span className="mt-1 inline-flex items-center rounded-md border border-red-300 bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800">
                                        {row.daysFromToday === 0 ? 'Due today' : 'Within 48h'}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap align-top">
                                    <span
                                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                                        row.isOverdue || row.isDueWithin48Hours
                                          ? 'border-red-200 bg-white/80 text-red-800'
                                          : 'border-slate-200 bg-slate-50 text-slate-700'
                                      }`}
                                    >
                                      {row.type}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 align-top max-w-xs">
                                    <p className="font-medium text-slate-900">{row.matterTitle}</p>
                                    {row.matterRef !== '-' && (
                                      <p className="font-mono text-[11px] text-slate-500">
                                        {row.matterRef}
                                      </p>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 align-top">{row.clientName}</td>
                                  <td className="px-4 py-3 whitespace-nowrap align-top">
                                    {row.advocateName}
                                  </td>
                                  <td className="px-4 py-3 align-top max-w-xs">
                                    <p>{row.purpose}</p>
                                    {row.courtLocation !== '-' && (
                                      <p className="text-[11px] text-slate-500 mt-0.5">
                                        {row.courtLocation}
                                      </p>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : (
                  <EmptyReportState
                    icon={CalendarClock}
                    title="No upcoming court dates or deadlines"
                    description={`There are no overdue items or scheduled dates within the next ${horizonDays} days${selectedAdvocate ? ` for ${selectedAdvocate.name}` : ''}.`}
                    canReset={
                      horizonDays !== 30 ||
                      selectedAdvocateId !== 'all' ||
                      activeReportFilterCount > 0
                    }
                    onReset={handleResetFilters}
                  />
                )
              )}

              {/* REPORT 5: UNBILLED TIME (WIP) */}
              {selectedReport === 'unbilled_time_wip' && wipReport && (
                wipReport.hasData ? (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Total Unbilled Hours</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                          {formatHours(wipReport.totalHours)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {wipReport.entriesCount}{' '}
                          {wipReport.entriesCount === 1 ? 'billable entry' : 'billable entries'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Total Unbilled Value</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-[#0b1f2d] tabular-nums">
                          {formatKES(wipReport.totalValueKES)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">Work in progress (KES)</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <p className="text-xs font-medium text-slate-500">Matters with WIP</p>
                        <p className="mt-2 text-2xl font-bold tracking-tight text-amber-700 tabular-nums">
                          {wipReport.mattersWithWipCount}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Across {wipReport.byAdvocate.length}{' '}
                          {wipReport.byAdvocate.length === 1 ? 'advocate' : 'advocates'}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                      <div className="mb-4 flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Top 10 Matters by Unbilled Value
                        </h3>
                        <span className="text-xs text-slate-500">KES</span>
                      </div>
                      <div className={`${wipChartHeightClass} w-full`}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={wipReport.top10Matters}
                            layout="vertical"
                            margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                            <XAxis
                              type="number"
                              tickFormatter={(val) => formatCompactKES(val)}
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              axisLine={{ stroke: '#cbd5e1' }}
                              tickLine={false}
                            />
                            <YAxis
                              type="category"
                              dataKey="chartLabel"
                              width={148}
                              tick={{ fontSize: 11, fill: '#334155' }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip content={<WipChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
                            <Bar dataKey="valueKES" fill="#0070ba" radius={[0, 4, 4, 0]} maxBarSize={26} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Unbilled Time Details
                        </h3>
                        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                          {(
                            [
                              { id: 'matter_advocate', label: 'Matter & Advocate' },
                              { id: 'matter', label: 'By Matter' },
                              { id: 'advocate', label: 'By Advocate' },
                            ] as const
                          ).map((mode) => (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => setWipGrouping(mode.id)}
                              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                wipGrouping === mode.id
                                  ? 'bg-white text-slate-900 shadow-2xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {mode.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        {wipGrouping === 'advocate' ? (
                          <table className="w-full min-w-[600px] text-left text-sm">
                            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                              <tr>
                                <th className="px-5 py-3">Advocate</th>
                                <th className="px-5 py-3 text-right">Matters</th>
                                <th className="px-5 py-3 text-right">Hours</th>
                                <th className="px-5 py-3 text-right">Value</th>
                                <th className="px-5 py-3">Oldest Entry Date</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-slate-700">
                              {wipReport.byAdvocate.map((row) => (
                                <tr key={row.advocateKey} className="hover:bg-slate-50/70">
                                  <td className="px-5 py-3 font-medium text-slate-900">
                                    {row.advocateName}
                                  </td>
                                  <td className="px-5 py-3 text-right tabular-nums">
                                    {row.mattersCount}
                                  </td>
                                  <td className="px-5 py-3 text-right tabular-nums">
                                    {formatHours(row.hours)}
                                  </td>
                                  <td className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums">
                                    {formatKES(row.valueKES)}
                                  </td>
                                  <td className="px-5 py-3 text-slate-600 tabular-nums">
                                    {row.oldestEntryDate}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot className="bg-slate-50 font-semibold text-slate-900 border-t border-slate-200">
                              <tr>
                                <td className="px-5 py-3">Total</td>
                                <td className="px-5 py-3 text-right tabular-nums">
                                  {wipReport.mattersWithWipCount}
                                </td>
                                <td className="px-5 py-3 text-right tabular-nums">
                                  {formatHours(wipReport.totalHours)}
                                </td>
                                <td className="px-5 py-3 text-right tabular-nums">
                                  {formatKES(wipReport.totalValueKES)}
                                </td>
                                <td className="px-5 py-3" />
                              </tr>
                            </tfoot>
                          </table>
                        ) : (
                          <table className="w-full min-w-[680px] text-left text-sm">
                            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                              <tr>
                                <th className="px-5 py-3">Matter</th>
                                <th className="px-5 py-3">
                                  {wipGrouping === 'matter' ? 'Advocates' : 'Advocate'}
                                </th>
                                <th className="px-5 py-3 text-right">Hours</th>
                                <th className="px-5 py-3 text-right">Value</th>
                                <th className="px-5 py-3">Oldest Entry Date</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-slate-700">
                              {(wipGrouping === 'matter'
                                ? wipReport.byMatter.map((r) => ({
                                    key: r.matterKey,
                                    matterRef: r.matterRef,
                                    matterTitle: r.matterTitle,
                                    advocate: r.advocateSummary,
                                    hours: r.hours,
                                    valueKES: r.valueKES,
                                    oldestEntryDate: r.oldestEntryDate,
                                  }))
                                : wipReport.byMatterAndAdvocate.map((r) => ({
                                    key: r.key,
                                    matterRef: r.matterRef,
                                    matterTitle: r.matterTitle,
                                    advocate: r.advocateName,
                                    hours: r.hours,
                                    valueKES: r.valueKES,
                                    oldestEntryDate: r.oldestEntryDate,
                                  }))
                              ).map((row) => (
                                <tr key={row.key} className="hover:bg-slate-50/70">
                                  <td className="px-5 py-3">
                                    <p className="font-medium text-slate-900">{row.matterTitle}</p>
                                    {row.matterRef !== '-' && (
                                      <p className="font-mono text-xs text-slate-500">
                                        {row.matterRef}
                                      </p>
                                    )}
                                  </td>
                                  <td className="px-5 py-3 text-slate-700">{row.advocate}</td>
                                  <td className="px-5 py-3 text-right tabular-nums">
                                    {formatHours(row.hours)}
                                  </td>
                                  <td className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums">
                                    {formatKES(row.valueKES)}
                                  </td>
                                  <td className="px-5 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                                    {row.oldestEntryDate}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot className="bg-slate-50 font-semibold text-slate-900 border-t border-slate-200">
                              <tr>
                                <td className="px-5 py-3">Total</td>
                                <td className="px-5 py-3" />
                                <td className="px-5 py-3 text-right tabular-nums">
                                  {formatHours(wipReport.totalHours)}
                                </td>
                                <td className="px-5 py-3 text-right tabular-nums">
                                  {formatKES(wipReport.totalValueKES)}
                                </td>
                                <td className="px-5 py-3" />
                              </tr>
                            </tfoot>
                          </table>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <EmptyReportState
                    icon={FileText}
                    title="No unbilled billable time"
                    description={`There are no unbilled billable time entries recorded between ${resolvedRange.label}${selectedAdvocate ? ` for ${selectedAdvocate.name}` : ''}.`}
                    canReset={hasNonDefaultFilters}
                    onReset={handleResetFilters}
                  />
                )
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};
