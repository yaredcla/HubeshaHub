function notFound(req, res) {
  res.status(404).json({ message: "Route not found." });
}

function errorHandler(error, req, res, next) {
  console.error(error);
  const status = error.status || 500;
  res.status(status).json({
    message: status === 500 ? "Something went wrong. Please try again." : error.message,
    ...(error.fields ? { fields: error.fields } : {})
  });
}

module.exports = { notFound, errorHandler };
