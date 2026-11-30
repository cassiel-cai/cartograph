function loadRepo(id) {
  return { id, kind: "repo" };
}

function saveRepo(record) {
  return record.id;
}

module.exports = {
  loadRepo: loadRepo,
  saveRepo: saveRepo,
};
