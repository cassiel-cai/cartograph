function loadPath(id) {
  return { id, kind: "path" };
}

function savePath(record) {
  return record.id;
}

module.exports = {
  loadPath: loadPath,
  savePath: savePath,
};
