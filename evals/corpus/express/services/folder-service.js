function loadFolder(id) {
  return { id, kind: "folder" };
}

function saveFolder(record) {
  return record.id;
}

module.exports = {
  loadFolder: loadFolder,
  saveFolder: saveFolder,
};
