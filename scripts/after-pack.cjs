const { rmSync } = require("node:fs");
const { join } = require("node:path");
module.exports = ({ appOutDir }) =>
  rmSync(join(appOutDir, "resources", "default_app.asar"), { force: true });
