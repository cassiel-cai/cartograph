function loadInvoice(id) {
  return { id, kind: "invoice" };
}

function saveInvoice(record) {
  return record.id;
}

module.exports = {
  loadInvoice: loadInvoice,
  saveInvoice: saveInvoice,
};
