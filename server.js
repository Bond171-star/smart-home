// โหลด Express เพื่อสร้างเว็บเซิร์ฟเวอร์และจัดการคำขอ HTTP
const express = require("express");
// โหลด path เพื่อประกอบตำแหน่งโฟลเดอร์ public ให้ถูกต้องทุกระบบ
const path = require("path");
// สร้างแอป Express หลักของเซิร์ฟเวอร์
const app = express();

// เริ่มเชื่อมต่อ MongoDB และเก็บ Promise สำหรับรอการเชื่อมต่อ
require("./database/mongoConnection");

// โหลด route และฟังก์ชันจัดการสถานะ Relay
const relay = require("./routes/relayRoutes");
// โหลดระบบล็อกอิน
const auth = require("./auth");

// ถ้าตั้งค่า auth ใน .env ไม่ครบ ให้หยุดทันที ไม่เปิดเว็บแบบไม่มีรหัส
try {
    auth.assertConfig();
} catch (err) {
    console.error("Auth config error:", err.message);
    process.exit(1);
}

// ปิดการแสดง X-Powered-By: Express
app.disable("x-powered-by");
// เชื่อใจ proxy ที่มาจากเครื่องตัวเอง (Tailscale) เพื่อให้ req.ip และ req.secure ถูกต้อง
app.set("trust proxy", "loopback");

// ตั้ง header ความปลอดภัยพื้นฐาน
app.use((req, res, next) => {
    res.set({
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
    });
    next();
});

// เปิดให้เซิร์ฟเวอร์อ่านข้อมูล JSON จากคำขอได้ จำกัดขนาดไว้เล็ก ๆ
app.use(express.json({ limit: "1kb" }));

// เส้นทางล็อกอิน/ล็อกเอาต์ต้องอยู่ก่อน requireAuth
app.post("/login", auth.login);
app.post("/logout", auth.logout);

// ทุกอย่างหลังบรรทัดนี้ต้องล็อกอินก่อน
app.use(auth.requireAuth);

// กำหนด public เป็นโฟลเดอร์สำหรับส่งไฟล์หน้าเว็บให้เบราว์เซอร์
app.use(express.static(path.join(__dirname, "public")));

// ผูกเส้นทางควบคุม Relay และอ่านสถานะเข้ากับ URL หลัก
app.use("/", relay.router);

// เลือกพอร์ตจาก environment หรือใช้พอร์ต 3000 เป็นค่าเริ่มต้น
const PORT = process.env.PORT || 3000;

(async () => {
    try { await relay.InitializeRelayState(); }
    catch (err) { console.error("Initialize state failed:", err.message); }
    relay.StartRelayMonitor();
    app.listen(PORT, () => console.log(`Server Start : http://localhost:${PORT}`));
})();