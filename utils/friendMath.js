const round2 = n => Math.round(n * 100) / 100;

// Balance = what the friend owes me. Positive: they owe me. Negative: I owe them.
//   I gave        -> they owe me more   (+)
//   I paid back   -> I owe them less    (+)
//   I took        -> I owe them more    (-)
//   They paid back-> they owe me less   (-)
const SIGN = { gave: 1, paidBack: 1, took: -1, gotBack: -1 };
const LABEL = { gave: 'I gave', gotBack: 'They paid back', took: 'I took', paidBack: 'I paid back' };

function totals(entries) {
  const t = { gave: 0, gotBack: 0, took: 0, paidBack: 0 };
  entries.forEach(e => (t[e.type] += e.amount));
  const balance = round2(entries.reduce((a, e) => a + SIGN[e.type] * e.amount, 0));
  return { gave: round2(t.gave), gotBack: round2(t.gotBack), took: round2(t.took), paidBack: round2(t.paidBack), balance };
}

const statusText = balance => (balance > 0 ? 'Owes me' : balance < 0 ? 'I owe' : 'Settled');

const DAY = 86400000;

// Open reminders. Repayments are applied to the oldest debts first, so a debt that has
// been fully paid back stops reminding. Handles both directions separately.
//   gave  -> collect from the friend   (repaid by gotBack)
//   took  -> pay back to the friend    (repaid by paidBack)
function dueItems(entries, now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const items = [];
  [['gave', 'gotBack', 'collect'], ['took', 'paidBack', 'pay']].forEach(([debtType, repayType, kind]) => {
    let repaid = entries.filter(e => e.type === repayType).reduce((a, e) => a + e.amount, 0);
    const debts = entries
      .filter(e => e.type === debtType)
      .sort((a, b) => new Date(a.date) - new Date(b.date) || new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    for (const d of debts) {
      const used = Math.min(repaid, d.amount);
      repaid -= used;
      const remaining = round2(d.amount - used);
      if (remaining > 0.009 && d.dueDate) {
        items.push({
          entry: d._id, kind, remaining, dueDate: d.dueDate, note: d.note || '',
          daysLeft: Math.round((new Date(d.dueDate).getTime() - today) / DAY)
        });
      }
    }
  });
  return items.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
}

module.exports = { SIGN, LABEL, totals, statusText, dueItems, round2 };
