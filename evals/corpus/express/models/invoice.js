function createInvoice(fields) {
  return {
    id: fields.id,
    total: fields.total,
    currency: fields.currency
  };
}

module.exports = { createInvoice };
