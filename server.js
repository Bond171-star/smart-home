// โหลด Express เพื่อสร้างเว็บเซิร์ฟเวอร์และจัดการคำขอ HTTP
const express = require("express");
// โหลด path เพื่อประกอบตำแหน่งโฟลเดอร์ public ให้ถูกต้องทุกระบบ
const path = require("path");
// สร้างแอป Express หลักของเซิร์ฟเวอร์
const app = express();

// เริ่มเชื่อมต่อ MongoDB และเก็บ Promise สำหรับรอการเชื่อมต่อ
const dbConnection = require("./database/mongoConnection");
// โหลด route และฟังก์ชันจัดการสถานะ Relay
const relay = require("./routes/relayRoutes");

// เปิดให้เซิร์ฟเวอร์อ่านข้อมูล JSON จากคำขอได้
app.use(express.json());

// กำหนด public เป็นโฟลเดอร์สำหรับส่งไฟล์หน้าเว็บให้เบราว์เซอร์
app.use(express.static(path.join(__dirname, "public")));

// ผูกเส้นทางควบคุม Relay และอ่านสถานะเข้ากับ URL หลัก
app.use("/", relay.router);

// เลือกพอร์ตจาก environment หรือใช้พอร์ต 3000 เป็นค่าเริ่มต้น
const PORT = process.env.PORT || 3000;

// รอให้ MongoDB เชื่อมต่อเสร็จก่อนเริ่มเปิดเซิร์ฟเวอร์
dbConnection
    // ทำงานส่วนเริ่มระบบเมื่อเชื่อมต่อฐานข้อมูลสำเร็จ
    .then(async () => {
        // อ่านสถานะ Relay ล่าสุดจาก log ในฐานข้อมูลหนึ่งครั้ง
        await relay.InitializeRelayState();
        // เริ่มตัวตรวจที่คอยบันทึกเมื่อสถานะ Relay เปลี่ยน
        relay.StartRelayMonitor();
        // เปิดเว็บเซิร์ฟเวอร์ที่พอร์ตที่กำหนด
        app.listen(PORT, () => {
            // แสดง URL ของเซิร์ฟเวอร์ในหน้าต่างคำสั่ง
            console.log(`Server Start : http://localhost:${PORT}`);
        });
    })
    // จัดการกรณีเชื่อมต่อ MongoDB ไม่สำเร็จ
    .catch((err) => {
        // แสดงสาเหตุการเชื่อมต่อฐานข้อมูลที่ล้มเหลว
        console.error("MongoDB connection failed:", err.message);
        // ตั้งรหัสจบโปรแกรมให้ระบบปฏิบัติการทราบว่าเริ่มระบบไม่สำเร็จ
        process.exitCode = 1;
    });
