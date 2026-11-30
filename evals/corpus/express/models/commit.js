function createCommit(fields) {
  return {
    sha: fields.sha,
    message: fields.message,
    authoredAt: fields.authoredAt
  };
}

module.exports = { createCommit };
