const fail = (status, message) => Object.assign(new Error(message), { status });

function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) throw fail(400, 'month must be YYYY-MM');
  const [y, m] = month.split('-').map(Number);
  return { $gte: new Date(Date.UTC(y, m - 1, 1)), $lt: new Date(Date.UTC(y, m, 1)) };
}

function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) throw fail(400, 'Date must be YYYY-MM-DD');
  const d = new Date(`${value}T00:00:00.000Z`);
  if (isNaN(d)) throw fail(400, 'Date must be YYYY-MM-DD');
  return d;
}

module.exports = { fail, monthRange, parseDate };
