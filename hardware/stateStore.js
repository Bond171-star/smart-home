const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "..", "data");
const STATE_FILE = path.join(DIR, "relay-state.json");
const PENDING_FILE = path.join(DIR, "pending-log.json");

function writeAtomic(file, obj) {
    fs.mkdirSync(DIR, { recursive: true });
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(obj));
    fs.renameSync(tmp, file);
}
function read(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}

module.exports = {
    saveState: (s) => writeAtomic(STATE_FILE, s),
    loadState: () => read(STATE_FILE, null),
    savePending: (p) => writeAtomic(PENDING_FILE, p),
    loadPending: () => read(PENDING_FILE, []),
};