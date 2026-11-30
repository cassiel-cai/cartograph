function loadEdge(id) {
  return { id, kind: "edge" };
}

function saveEdge(record) {
  return record.id;
}

module.exports = {
  loadEdge: loadEdge,
  saveEdge: saveEdge,
};
