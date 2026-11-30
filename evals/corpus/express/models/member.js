function createMember(fields) {
  return {
    id: fields.id,
    email: fields.email,
    name: fields.name
  };
}

module.exports = { createMember };
