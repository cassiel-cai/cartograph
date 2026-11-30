function loadBilling(id) {
  return { id, kind: "billing" };
}

function saveBilling(record) {
  return record.id;
}

module.exports = {
  loadBilling: loadBilling,
  saveBilling: saveBilling,
};
