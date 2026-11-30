function createRepo(fields) {
  return {
    id: fields.id,
    url: fields.url,
    defaultBranch: fields.defaultBranch
  };
}

module.exports = { createRepo };
