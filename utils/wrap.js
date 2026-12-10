// Forwards async errors to Express; honours err.status for expected failures.
module.exports = fn => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(err =>
    err.status ? res.status(err.status).json({ error: err.message }) : next(err)
  );
