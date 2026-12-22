const { spawn } = require("child_process");
const path = require("path");

let proc = null;
let lastBits = null;

function start() {
    if (process.env.GPIO_ENABLED !== "1") {
        console.log("GPIO disabled (set GPIO_ENABLED=1 on the Pi)");
        return;
    }
    proc = spawn("python3", [path.join(__dirname, "gpio_helper.py")], {
        stdio: ["pipe", "inherit", "inherit"],
        env: process.env,
    });
    proc.stdin.on("error", () => {});
    proc.on("exit", (code) => {
        console.error("GPIO helper exited with code", code, "- restarting in 2s");
        proc = null;
        setTimeout(() => {
            start();
            if (lastBits) write(lastBits);
        }, 2000);
    });
}

function write(states) {
    lastBits = states;
    if (proc && proc.stdin.writable) {
        proc.stdin.write(states.map((s) => (s ? "1" : "0")).join("") + "\n");
    }
}

module.exports = { start, write };