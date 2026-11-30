function loadMember(id) {
  return { id, kind: "member" };
}

function saveMember(record) {
  return record.id;
}

module.exports = {
  loadMember: loadMember,
  saveMember: saveMember,
};
