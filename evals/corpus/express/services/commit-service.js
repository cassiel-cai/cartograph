function loadCommit(id) {
  return { id, kind: "commit" };
}

function saveCommit(record) {
  return record.id;
}

module.exports = {
  loadCommit: loadCommit,
  saveCommit: saveCommit,
};
