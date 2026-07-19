function notFound(req, res) {
  res.status(404).json({ message: "Route not found." });
}

function errorHandler(error, req, res, next) {
  console.error(error);
  const status = error.status || 500;
  const errors = Array.isArray(error.errors)
    ? error.errors
    : Object.entries(error.fields || {}).map(([field, message]) => ({ field, message }));
  res.status(status).json({
    ...(error.publicError ? { error: error.publicError } : {}),
    ...(error.code ? { code: error.code } : {}),
    message: status === 500 ? "Something went wrong. Please try again." : error.message,
    ...(errors.length ? { errors } : {}),
    ...(error.fields ? { fields: error.fields } : {}),
    ...(error.retry_after_seconds ? { retry_after_seconds: error.retry_after_seconds } : {})
  });
}

module.exports = { notFound, errorHandler };
