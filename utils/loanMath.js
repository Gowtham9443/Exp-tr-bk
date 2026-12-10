const round2 = n => Math.round(n * 100) / 100;

// Standard reducing-balance EMI. Zero interest splits the amount evenly.
function calcEmi(principal, annualRate, months) {
  if (!months) return 0;
  const r = annualRate / 12 / 100;
  if (!r) return round2(principal / months);
  const f = Math.pow(1 + r, months);
  return round2((principal * r * f) / (f - 1));
}

function addMonths(date, n) {
  const d = new Date(date);
  const day = d.getUTCDate();
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(day, last));
  return out;
}

const DAY = 86400000;

// Where a loan stands, from its terms and the payments recorded so far.
function summarize(loan, payments, now = new Date()) {
  const totalPayable = round2(loan.emi * loan.tenureMonths);
  const paid = round2(payments.reduce((a, p) => a + p.amount, 0));
  const remaining = Math.max(0, round2(totalPayable - paid));
  const closed = remaining < 0.01;
  const emisPaid = Math.min(loan.tenureMonths, Math.floor(paid / loan.emi + 1e-9));
  const nextDue = closed ? null : addMonths(loan.startDate, emisPaid);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  return {
    totalPayable,
    totalInterest: round2(totalPayable - loan.principal),
    paid,
    remaining,
    progress: totalPayable ? Math.min(1, paid / totalPayable) : 1,
    emisPaid,
    emisLeft: Math.max(0, loan.tenureMonths - emisPaid),
    closed,
    nextDue,
    daysToDue: nextDue ? Math.round((nextDue.getTime() - today) / DAY) : null,
    lastEmiDate: addMonths(loan.startDate, loan.tenureMonths - 1)
  };
}

module.exports = { calcEmi, addMonths, summarize, round2 };
