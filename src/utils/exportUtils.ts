import { jsPDF } from 'jspdf';
import type { SaleRecord, ShopProfile, ShopReportResponse } from '../services/api';

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  AED: 'AED ',
  GBP: '£',
};

const PDF_CURRENCY_PREFIX: Record<string, string> = {
  INR: 'Rs. ',
  USD: '$',
  AED: 'AED ',
  GBP: 'GBP ',
};

export function formatMoney(amount: number, currency = 'INR'): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? '₹';
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = Math.abs(safe).toLocaleString('en-IN', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${safe < 0 ? '-' : ''}${symbol}${formatted}`;
}

function pdfMoney(amount: number, currency = 'INR'): string {
  const prefix = PDF_CURRENCY_PREFIX[currency] ?? 'Rs. ';
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = Math.abs(safe).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${safe < 0 ? '-' : ''}${prefix}${formatted}`;
}

/**
 * Neutralizes spreadsheet formula injection in CSV exports (OWASP CSV Injection defense).
 */
function csvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Builds a strict https://wa.me/ URL prefilled with a clean Kirana invoice text.
 */
export function buildWhatsAppBillUrl(params: {
  shopName: string;
  shopAddress?: string | null;
  sale: SaleRecord;
  currency?: string;
}): string {
  const currency = params.currency ?? 'INR';
  const dateStr = new Date(params.sale.sale_date).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const lines: string[] = [
    `*${params.shopName}*`,
    ...(params.shopAddress ? [params.shopAddress] : []),
    `Invoice: ${params.sale.invoice_number ?? params.sale.id.slice(0, 8).toUpperCase()}`,
    `Date: ${dateStr}`,
    ...(params.sale.customer_name ? [`Customer: ${params.sale.customer_name}`] : []),
    '------------------------',
    ...params.sale.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.name} (${item.quantity} ${item.unit} x ${formatMoney(item.unit_price, currency)}) = ${formatMoney(item.line_total, currency)}`
    ),
    '------------------------',
    `Subtotal: ${formatMoney(params.sale.subtotal, currency)}`,
    ...(params.sale.discount > 0
      ? [`Discount: -${formatMoney(params.sale.discount, currency)}`]
      : []),
    `*Total: ${formatMoney(params.sale.total_amount, currency)}*`,
    `Payment: ${params.sale.payment_method === 'credit' ? 'Udhaar (Credit)' : params.sale.payment_method.toUpperCase()}`,
    '',
    'Thank you for shopping with us!',
  ];

  const digits = (params.sale.customer_phone ?? '').replace(/\D/g, '');
  const phonePrefix = digits.length === 10 ? `91${digits}` : digits.length >= 11 ? digits : '';
  const encodedText = encodeURIComponent(lines.join('\n'));
  return phonePrefix
    ? `https://wa.me/${phonePrefix}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
}

export function buildWhatsAppUdhaarReminderUrl(params: {
  shopName: string;
  customerName: string;
  customerPhone?: string | null;
  balance: number;
  currency?: string;
  language?: 'mr' | 'hi' | 'en';
}): string {
  const currency = params.currency ?? 'INR';
  const lang = params.language ?? 'mr';
  const formattedBalance = formatMoney(params.balance, currency);

  let lines: string[];
  if (lang === 'mr') {
    lines = [
      `नमस्कार ${params.customerName},`,
      `*${params.shopName}* कडून नम्र आठवण: तुमच्या उधार खात्यावर सध्या *${formattedBalance}* येणे बाकी आहे.`,
      'तुमच्या सोयीनुसार रोख किंवा UPI ने भरणा करू शकता. धन्यवाद!',
    ];
  } else if (lang === 'hi') {
    lines = [
      `नमस्ते ${params.customerName} जी,`,
      `*${params.shopName}* की ओर से विनम्र निवेदन: आपके खाते में अभी *${formattedBalance}* बाकी हैं।`,
      'कृपया अपनी सुविधा अनुसार नकद या UPI से भुगतान कर दें। धन्यवाद!',
    ];
  } else {
    lines = [
      `Namaste ${params.customerName},`,
      `A polite reminder from *${params.shopName}*: your current khata balance is *${formattedBalance}*.`,
      'You may pay by Cash or UPI at your convenience. Thank you!',
    ];
  }

  const digits = (params.customerPhone ?? '').replace(/\D/g, '');
  const phonePrefix = digits.length === 10 ? `91${digits}` : digits.length >= 11 ? digits : '';
  const encoded = encodeURIComponent(lines.join('\n'));
  return phonePrefix
    ? `https://wa.me/${phonePrefix}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function exportReportToCsv(report: ShopReportResponse): void {
  const rows: string[] = [];
  rows.push([csvCell('Dukaan AI Financial Report'), csvCell(report.shopName)].join(','));
  rows.push([csvCell('Period'), csvCell(`${report.periodLabel} (${report.startDate} to ${report.endDate})`)].join(','));
  rows.push('');

  rows.push([csvCell('Metric'), csvCell(`Amount (${report.currency})`)].join(','));
  rows.push([csvCell('Total Sales'), csvCell(report.totals.salesTotal)].join(','));
  rows.push([csvCell('Cash & UPI Received'), csvCell(report.totals.cashReceived)].join(','));
  rows.push([csvCell('Credit (Udhaar) Sales'), csvCell(report.totals.creditSalesTotal)].join(','));
  rows.push([csvCell('Udhaar Payments Received'), csvCell(report.totals.creditPaymentsReceived)].join(','));
  rows.push([csvCell('Purchases'), csvCell(report.totals.purchasesTotal)].join(','));
  rows.push([csvCell('Expenses'), csvCell(report.totals.expensesTotal)].join(','));
  rows.push([csvCell('Cost of Goods Sold (COGS)'), csvCell(report.totals.cogs)].join(','));
  rows.push([csvCell('Estimated Gross Profit'), csvCell(report.totals.estimatedGrossProfit)].join(','));
  rows.push([csvCell('Estimated Net Profit'), csvCell(report.totals.estimatedNetProfit)].join(','));
  rows.push([csvCell('Pending Udhaar to Collect'), csvCell(report.totals.totalUdhaarToCollect)].join(','));
  rows.push('');

  rows.push([csvCell('Product Performance'), csvCell('Unit'), csvCell('Qty Sold'), csvCell('Revenue'), csvCell('Cost'), csvCell('Est. Profit'), csvCell('Margin %')].join(','));
  for (const p of report.productPerformance) {
    rows.push(
      [
        csvCell(p.name),
        csvCell(p.unit),
        csvCell(p.quantitySold),
        csvCell(p.revenue),
        csvCell(p.cost),
        csvCell(p.estimatedProfit),
        csvCell(`${p.marginPercent}%`),
      ].join(',')
    );
  }
  rows.push('');

  rows.push([csvCell('Expense Breakdown'), csvCell('Entries'), csvCell('Amount'), csvCell('Share %')].join(','));
  for (const e of report.expenseBreakdown) {
    rows.push(
      [csvCell(e.category), csvCell(e.count), csvCell(e.amount), csvCell(`${e.percentage}%`)].join(',')
    );
  }

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerFileDownload(blob, `dukaan-report-${report.period}-${report.endDate}.csv`);
}

export function exportReportToPdf(report: ShopReportResponse): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 48;
  const left = 42;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(16, 24, 40);
  doc.text(report.shopName, left, y);
  y += 20;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(100, 116, 139);
  doc.text(`Financial Report · ${report.periodLabel} (${report.startDate} to ${report.endDate})`, left, y);
  y += 24;

  doc.setDrawColor(226, 232, 240);
  doc.line(left, y, 552, y);
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(16, 24, 40);
  doc.text('Summary', left, y);
  y += 18;

  const summaryRows: Array<[string, string]> = [
    ['Total Sales', pdfMoney(report.totals.salesTotal, report.currency)],
    ['Cash & UPI Received', pdfMoney(report.totals.cashReceived, report.currency)],
    ['Credit (Udhaar) Sales', pdfMoney(report.totals.creditSalesTotal, report.currency)],
    ['Total Purchases', pdfMoney(report.totals.purchasesTotal, report.currency)],
    ['Total Expenses', pdfMoney(report.totals.expensesTotal, report.currency)],
    ['Estimated Gross Profit', pdfMoney(report.totals.estimatedGrossProfit, report.currency)],
    ['Estimated Net Profit', pdfMoney(report.totals.estimatedNetProfit, report.currency)],
    ['Total Udhaar to Collect', pdfMoney(report.totals.totalUdhaarToCollect, report.currency)],
  ];

  doc.setFontSize(10.5);
  for (const [label, value] of summaryRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(label, left, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(16, 24, 40);
    doc.text(value, 552, y, { align: 'right' });
    y += 18;
  }

  y += 10;
  doc.line(left, y, 552, y);
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(16, 24, 40);
  doc.text('Top Product Performance', left, y);
  y += 18;

  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Product', left, y);
  doc.text('Qty Sold', 290, y, { align: 'right' });
  doc.text('Revenue', 415, y, { align: 'right' });
  doc.text('Est. Profit', 552, y, { align: 'right' });
  y += 14;

  if (report.productPerformance.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.text('No product sales recorded in this period.', left, y);
    y += 18;
  } else {
    for (const p of report.productPerformance.slice(0, 15)) {
      if (y > 740) {
        doc.addPage();
        y = 48;
      }
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(p.name.slice(0, 34), left, y);
      doc.text(`${p.quantitySold} ${p.unit}`, 290, y, { align: 'right' });
      doc.text(pdfMoney(p.revenue, report.currency), 415, y, { align: 'right' });
      doc.setTextColor(5, 150, 105);
      doc.text(pdfMoney(p.estimatedProfit, report.currency), 552, y, { align: 'right' });
      y += 16;
    }
  }

  if (report.expenseBreakdown.length > 0) {
    y += 14;
    if (y > 700) {
      doc.addPage();
      y = 48;
    }
    doc.line(left, y, 552, y);
    y += 22;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(16, 24, 40);
    doc.text('Expense Breakdown', left, y);
    y += 18;

    doc.setFontSize(10);
    for (const e of report.expenseBreakdown) {
      if (y > 750) {
        doc.addPage();
        y = 48;
      }
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(`${e.category} (${e.percentage}%)`, left, y);
      doc.setFont('helvetica', 'bold');
      doc.text(pdfMoney(e.amount, report.currency), 552, y, { align: 'right' });
      y += 16;
    }
  }

  doc.save(`dukaan-report-${report.period}-${report.endDate}.pdf`);
}

export function exportInvoiceToPdf(params: {
  shop: ShopProfile | null;
  sale: SaleRecord;
}): void {
  const { shop, sale } = params;
  const currency = shop?.currency ?? 'INR';
  const doc = new jsPDF({ unit: 'pt', format: 'a5' });
  let y = 38;
  const left = 28;
  const right = 392;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(16, 24, 40);
  doc.text(shop?.name ?? 'Dukaan AI Shop', left, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  if (shop?.address) {
    doc.text(shop.address.slice(0, 65), left, y);
    y += 13;
  }
  if (shop?.gstin) {
    doc.text(`GSTIN: ${shop.gstin}`, left, y);
    y += 13;
  }

  const invNo = sale.invoice_number ?? sale.id.slice(0, 8).toUpperCase();
  const dateStr = new Date(sale.sale_date).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  y += 4;
  doc.setTextColor(30, 41, 59);
  doc.text(`Invoice: ${invNo}`, left, y);
  doc.text(dateStr, right, y, { align: 'right' });
  y += 14;

  if (sale.customer_name) {
    doc.text(`Customer: ${sale.customer_name}`, left, y);
    y += 14;
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(left, y, right, y);
  y += 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Item', left, y);
  doc.text('Qty', 240, y, { align: 'right' });
  doc.text('Rate', 310, y, { align: 'right' });
  doc.text('Total', right, y, { align: 'right' });
  y += 14;

  doc.setFont('helvetica', 'normal');
  for (const item of sale.items) {
    if (y > 520) {
      doc.addPage();
      y = 38;
    }
    doc.text(item.name.slice(0, 28), left, y);
    doc.text(`${item.quantity} ${item.unit}`, 240, y, { align: 'right' });
    doc.text(pdfMoney(item.unit_price, currency), 310, y, { align: 'right' });
    doc.text(pdfMoney(item.line_total, currency), right, y, { align: 'right' });
    y += 15;
  }

  y += 6;
  doc.line(left, y, right, y);
  y += 16;

  doc.text('Subtotal', 250, y);
  doc.text(pdfMoney(sale.subtotal, currency), right, y, { align: 'right' });
  y += 15;

  if (sale.discount > 0) {
    doc.text('Discount', 250, y);
    doc.text(`-${pdfMoney(sale.discount, currency)}`, right, y, { align: 'right' });
    y += 15;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(16, 24, 40);
  doc.text('Grand Total', 250, y);
  doc.text(pdfMoney(sale.total_amount, currency), right, y, { align: 'right' });
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Payment Mode: ${sale.payment_method === 'credit' ? 'Udhaar (Credit)' : sale.payment_method.toUpperCase()}`,
    left,
    y
  );

  doc.save(`invoice-${invNo}.pdf`);
}
