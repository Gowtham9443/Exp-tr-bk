// Builds report data and renders it as PDF, Excel, CSV or JSON.
const writeXlsxFile = require('write-excel-file/node');
const PDFDocument = require('pdfkit');

const round2 = n => Math.round(n * 100) / 100;
const sum = list => round2(list.reduce((a, x) => a + x.amount, 0));
const day = d => new Date(d).toISOString().slice(0, 10);

// Standard PDF fonts cannot draw the rupee sign, so the PDF uses "Rs."
const PDF_SYMBOL = { INR: 'Rs. ', USD: '$', EUR: '€', GBP: '£' };
const XLSX_FORMAT = { INR: '"₹"#,##0.00', USD: '"$"#,##0.00', EUR: '"€"#,##0.00', GBP: '"£"#,##0.00' };
const DEFAULT_BRAND = '#4338ca';
const { LABEL: FRIEND_LABEL, statusText: friendStatus } = require('./friendMath');

function fmtMoney(n, cur) {
  const body = Math.abs(n).toLocaleString(cur === 'INR' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  });
  return `${n < 0 ? '-' : ''}${PDF_SYMBOL[cur] || cur + ' '}${body}`;
}

function buildReport({ user, label, expenses, incomes, savings, bikeServices = [], loans = [], friends = [], friendEntries = [] }) {
  const spent = sum(expenses);
  const income = sum(incomes);
  const saved = sum(savings);

  const groups = {};
  expenses.forEach(e => (groups[e.category] = round2((groups[e.category] || 0) + e.amount)));
  const byCategory = Object.entries(groups)
    .map(([category, amount]) => ({ category, amount, share: spent ? amount / spent : 0 }))
    .sort((a, b) => b.amount - a.amount);

  return {
    label,
    user: { name: user.name, email: user.email, currency: user.currency },
    totals: { income, spent, saved, balance: round2(income - spent - saved) },
    byCategory,
    expenses: expenses.map(e => ({
      date: day(e.date), title: e.title, category: e.category,
      paymentMethod: e.paymentMethod, amount: e.amount, note: e.note || ''
    })),
    incomes: incomes.map(i => ({ date: day(i.date), source: i.source, amount: i.amount, note: i.note || '' })),
    savings: savings.map(s => ({ date: day(s.date), kind: s.kind, amount: s.amount, note: s.note || '' })),
    bikeServices: bikeServices.map(s => ({
      date: day(s.date), bike: s.bike, type: s.type, odometer: s.odometer, cost: s.cost,
      nextDue: [s.nextDueDate ? day(s.nextDueDate) : '', s.nextDueKm != null ? `${s.nextDueKm} km` : ''].filter(Boolean).join(' / '),
      note: s.note || ''
    })),
    friends: friends.map(f => ({ name: f.name, status: friendStatus(f.balance), amount: Math.abs(f.balance) })),
    friendEntries: friendEntries.map(e => ({
      date: day(e.date), friend: e.friendName, type: FRIEND_LABEL[e.type], amount: e.amount, note: e.note || ''
    })),
    loans: loans.map(l => ({
      name: l.name, type: l.type, lender: l.lender || '', principal: l.principal, interestRate: l.interestRate,
      tenureMonths: l.tenureMonths, emi: l.emi, paid: l.summary.paid, remaining: l.summary.remaining,
      nextDue: l.summary.nextDue ? day(l.summary.nextDue) : '', status: l.summary.closed ? 'Paid off' : 'Active'
    }))
  };
}

/* ---------------- CSV ---------------- */
function makeCsv(r) {
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = []
    .concat(r.incomes.map(i => [i.date, 'Income', i.source, '', '', i.amount, i.note]))
    .concat(r.savings.map(s => [s.date, 'Savings', s.kind, '', '', s.amount, s.note]))
    .concat(r.expenses.map(e => [e.date, 'Expense', e.title, e.category, e.paymentMethod, e.amount, e.note]))
    .sort((a, b) => a[0].localeCompare(b[0]));
  rows.unshift(['Date', 'Type', 'Title', 'Category', 'Paid with', 'Amount', 'Note']);
  return '\uFEFF' + rows.map(row => row.map(esc).join(',')).join('\r\n');
}

/* ---------------- JSON ---------------- */
function makeJson(r) {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      period: r.label,
      user: r.user,
      totals: r.totals,
      byCategory: r.byCategory.map(c => ({ category: c.category, amount: c.amount })),
      income: r.incomes,
      savings: r.savings,
      bikeServices: r.bikeServices,
      friends: r.friends,
      friendEntries: r.friendEntries,
      loans: r.loans,
      expenses: r.expenses
    },
    null,
    2
  );
}

/* ---------------- Excel ---------------- */
async function makeXlsx(r, brand = DEFAULT_BRAND) {
  const TEAL = brand;
  const money = XLSX_FORMAT[r.user.currency] || '#,##0.00';
  const writeFile = writeXlsxFile.default || writeXlsxFile;

  const head = labels => labels.map(value => ({
    value, fontWeight: 'bold', textColor: '#ffffff', backgroundColor: TEAL, alignVertical: 'center'
  }));
  const text = value => ({ value: value || '', type: String });
  const date = value => ({ value: new Date(value + 'T00:00:00Z'), type: Date, format: 'yyyy-mm-dd' });
  const amount = value => ({ value, type: Number, format: money });

  const sheet = (name, labels, widths, rows) => ({
    sheet: name,
    data: [head(labels), ...rows],
    columns: widths.map(width => ({ width })),
    stickyRowsCount: 1
  });

  // Summary: totals are live formulas over the other sheets (no leading '=' in the file format)
  const sumOf = (name, col, count) => (count ? `SUM(${name}!${col}2:${col}${count + 1})` : '0');
  const bold = value => ({ value, fontWeight: 'bold' });
  const total = formula => ({ value: formula, type: 'Formula', format: money, fontWeight: 'bold' });

  const summaryRows = [
    [{ value: 'Daily Expenses report', fontSize: 16, fontWeight: 'bold', textColor: TEAL }],
    [{ value: `${r.label} | ${r.user.name} | ${r.user.email}`, textColor: '#64668c' }],
    [],
    [bold('Income'), total(sumOf('Income', 'D', r.incomes.length))],
    [bold('Expenses'), total(sumOf('Expenses', 'F', r.expenses.length))],
    [bold('Savings'), total(sumOf('Savings', 'D', r.savings.length))],
    [bold('Balance'), total('B4-B5-B6')]
  ];
  if (r.byCategory.length) {
    summaryRows.push([], head(['Category', 'Amount', 'Share']));
    r.byCategory.forEach(c =>
      summaryRows.push([text(c.category), amount(c.amount), { value: c.share, type: Number, format: '0.0%' }])
    );
  }

  return writeFile([
    { sheet: 'Summary', data: summaryRows, columns: [{ width: 28 }, { width: 20 }, { width: 12 }] },
    sheet('Expenses', ['Date', 'Title', 'Category', 'Paid with', 'Note', 'Amount'], [12, 28, 16, 14, 32, 14],
      r.expenses.map(e => [date(e.date), text(e.title), text(e.category), text(e.paymentMethod), text(e.note), amount(e.amount)])),
    sheet('Income', ['Date', 'Type', 'Note', 'Amount'], [12, 16, 36, 14],
      r.incomes.map(i => [date(i.date), text(i.source), text(i.note), amount(i.amount)])),
    sheet('Savings', ['Date', 'Type', 'Note', 'Amount'], [12, 18, 36, 14],
      r.savings.map(v => [date(v.date), text(v.kind), text(v.note), amount(v.amount)])),
    sheet('Bike service', ['Date', 'Bike', 'Type', 'Odometer (km)', 'Cost', 'Next due', 'Note'], [12, 16, 18, 14, 14, 22, 30],
      r.bikeServices.map(s => [date(s.date), text(s.bike), text(s.type),
        { value: s.odometer ?? undefined, type: Number, format: '#,##0' }, amount(s.cost), text(s.nextDue), text(s.note)])),
    sheet('Loans', ['Loan', 'Type', 'Lender', 'Amount', 'Rate %', 'Months', 'EMI', 'Paid', 'Remaining', 'Next due', 'Status'],
      [22, 16, 18, 14, 9, 9, 13, 14, 14, 12, 11],
      r.loans.map(l => [text(l.name), text(l.type), text(l.lender), amount(l.principal),
        { value: l.interestRate, type: Number, format: '0.00' }, { value: l.tenureMonths, type: Number },
        amount(l.emi), amount(l.paid), amount(l.remaining), text(l.nextDue), text(l.status)])),
    sheet('Friends', ['Friend', 'Status', 'Amount'], [24, 14, 16],
      r.friends.map(f => [text(f.name), text(f.status), amount(f.amount)])),
    sheet('Friend entries', ['Date', 'Friend', 'Type', 'Amount', 'Note'], [12, 20, 16, 14, 32],
      r.friendEntries.map(e => [date(e.date), text(e.friend), text(e.type), amount(e.amount), text(e.note)]))
  ]).toBuffer();
}

/* ---------------- PDF ---------------- */
function makePdf(r, brand = DEFAULT_BRAND) {
  return new Promise((resolve, reject) => {
    const TEAL = brand;
    const doc = new PDFDocument({
      size: 'A4', margin: 40, bufferPages: true,
      info: { Title: `Daily Expenses - ${r.label}`, Author: 'Daily Expenses' }
    });
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const cur = r.user.currency;
    const M = n => fmtMoney(n, cur);
    const L = 40;
    const W = 515;
    const INK = '#1a1b3a', MUTED = '#64668c', LINE = '#e3e4f2', SOFT = '#f4f5fb';
    const RED = '#cf3f22', GREEN = '#2f8f1f';
    const bottom = () => doc.page.height - doc.page.margins.bottom - 20;

    // header band
    doc.rect(0, 0, doc.page.width, 86).fill(TEAL);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text('Daily Expenses', L, 26, { lineBreak: false });
    doc.fillColor('#dcdcff').font('Helvetica').fontSize(10.5)
      .text(`${r.label}   |   ${r.user.name}   |   ${r.user.email}`, L, 54, { width: W, height: 14, ellipsis: true });

    // summary boxes
    const boxes = [
      ['Income', r.totals.income, INK], ['Expenses', r.totals.spent, RED],
      ['Savings', r.totals.saved, GREEN], ['Balance', r.totals.balance, r.totals.balance < 0 ? RED : TEAL]
    ];
    const bw = (W - 30) / 4;
    const by = 110;
    boxes.forEach(([label, value, color], i) => {
      const x = L + i * (bw + 10);
      doc.roundedRect(x, by, bw, 54, 8).fill(SOFT);
      doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(label, x + 10, by + 10, { width: bw - 20, lineBreak: false });
      doc.fillColor(color).font('Helvetica-Bold').fontSize(11.5).text(M(value), x + 10, by + 28, { width: bw - 20, lineBreak: false });
    });
    doc.y = by + 54 + 26;

    function table(title, cols, rows, totalText) {
      if (doc.y + 70 > bottom()) doc.addPage();
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(13).text(title, L, doc.y, { lineBreak: false });
      doc.y += 22;

      const header = () => {
        const y = doc.y;
        doc.rect(L, y, W, 22).fill(TEAL);
        let x = L;
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9);
        cols.forEach(c => {
          doc.text(c.label, x + 6, y + 7, { width: c.w - 12, align: c.align || 'left', lineBreak: false });
          x += c.w;
        });
        doc.y = y + 22;
      };
      header();

      rows.forEach((row, i) => {
        if (doc.y + 22 > bottom()) { doc.addPage(); header(); }
        const y = doc.y;
        if (i % 2) doc.rect(L, y, W, 22).fill(SOFT);
        doc.fillColor(INK).font('Helvetica').fontSize(9);
        let x = L;
        cols.forEach(c => {
          const v = c.fmt ? c.fmt(row[c.key]) : String(row[c.key] ?? '');
          doc.text(v, x + 6, y + 7, { width: c.w - 12, height: 11, ellipsis: true, align: c.align || 'left' });
          x += c.w;
        });
        doc.y = y + 22;
      });

      if (!rows.length) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(9).text('No entries.', L + 6, doc.y + 7, { lineBreak: false });
        doc.y += 28;
      } else if (totalText) {
        if (doc.y + 24 > bottom()) doc.addPage();
        const y = doc.y;
        doc.moveTo(L, y).lineTo(L + W, y).lineWidth(1).strokeColor(LINE).stroke();
        const last = cols[cols.length - 1];
        doc.fillColor(INK).font('Helvetica-Bold').fontSize(9.5);
        doc.text('Total', L + 6, y + 7, { width: 120, lineBreak: false });
        doc.text(totalText, L + W - last.w + 6, y + 7, { width: last.w - 12, align: 'right', lineBreak: false });
        doc.y = y + 26;
      }
      doc.y += 14;
    }

    const amount = { key: 'amount', label: 'Amount', w: 80, align: 'right', fmt: M };

    table('Spending by category', [
      { key: 'category', label: 'Category', w: 235 },
      { key: 'share', label: 'Share', w: 100, align: 'right', fmt: v => (v * 100).toFixed(1) + '%' },
      { ...amount, w: 180 }
    ], r.byCategory, M(r.totals.spent));

    table('Expenses', [
      { key: 'date', label: 'Date', w: 62 },
      { key: 'title', label: 'Title', w: 128 },
      { key: 'category', label: 'Category', w: 78 },
      { key: 'paymentMethod', label: 'Paid with', w: 72 },
      { key: 'note', label: 'Note', w: 95 },
      amount
    ], r.expenses, M(r.totals.spent));

    table('Income', [
      { key: 'date', label: 'Date', w: 62 },
      { key: 'source', label: 'Type', w: 100 },
      { key: 'note', label: 'Note', w: 253 },
      { ...amount, w: 100 }
    ], r.incomes, M(r.totals.income));

    table('Savings', [
      { key: 'date', label: 'Date', w: 62 },
      { key: 'kind', label: 'Type', w: 100 },
      { key: 'note', label: 'Note', w: 253 },
      { ...amount, w: 100 }
    ], r.savings, M(r.totals.saved));

    table('Bike service', [
      { key: 'date', label: 'Date', w: 62 },
      { key: 'bike', label: 'Bike', w: 80 },
      { key: 'type', label: 'Type', w: 100 },
      { key: 'odometer', label: 'Odometer', w: 68, align: 'right', fmt: v => (v == null ? '' : v.toLocaleString('en-IN') + ' km') },
      { key: 'nextDue', label: 'Next due', w: 105 },
      { ...amount, w: 100, key: 'cost' }
    ], r.bikeServices, M(r.bikeServices.reduce((a, s) => a + s.cost, 0)));

    table('Loans', [
      { key: 'name', label: 'Loan', w: 105 },
      { key: 'status', label: 'Status', w: 58 },
      { key: 'emi', label: 'EMI', w: 80, align: 'right', fmt: M },
      { key: 'paid', label: 'Paid', w: 90, align: 'right', fmt: M },
      { key: 'remaining', label: 'Remaining', w: 98, align: 'right', fmt: M },
      { key: 'nextDue', label: 'Next due', w: 84 }
    ], r.loans);

    table('Friends (current balances)', [
      { key: 'name', label: 'Friend', w: 215 },
      { key: 'status', label: 'Status', w: 100 },
      { ...amount, w: 200 }
    ], r.friends);

    table('Friend entries', [
      { key: 'date', label: 'Date', w: 62 },
      { key: 'friend', label: 'Friend', w: 110 },
      { key: 'type', label: 'Type', w: 95 },
      { key: 'note', label: 'Note', w: 168 },
      { ...amount, w: 80 }
    ], r.friendEntries);

    // page numbers
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      const margin = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.fillColor('#9a9cc4').font('Helvetica').fontSize(8)
        .text(`Page ${i + 1} of ${range.count}`, L, doc.page.height - 28, { width: W, align: 'center', lineBreak: false });
      doc.page.margins.bottom = margin;
    }
    doc.end();
  });
}

module.exports = { buildReport, makeCsv, makeJson, makeXlsx, makePdf };
