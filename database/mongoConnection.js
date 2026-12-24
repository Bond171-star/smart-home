const mongoose = require("mongoose");

let resolveReady;
const ready = new Promise((r) => (resolveReady = r));

mongoose.connection.on("connected", () => { console.log("MongoDB Connected"); resolveReady(); });
mongoose.connection.on("disconnected", () => console.warn("MongoDB disconnected"));

async function connect() {
    try {
        await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    } catch (err) {
        console.error("MongoDB connect failed, retry in 5s:", err.message);
        setTimeout(connect, 5000);
    }
}
connect();

module.exports = { ready };