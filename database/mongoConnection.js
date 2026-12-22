// โหลด Mongoose สำหรับเชื่อมต่อและจัดการข้อมูล MongoDB
const mongoose = require("mongoose");

// เชื่อมต่อฐานข้อมูลตาม URI ที่กำหนด หรือใช้ฐาน smarthome ในเครื่อง
const connection = mongoose.connect(
    process.env.MONGODB_URI || "mongodb://admin:1234@192.168.1.28:27017/smarthome?authSource=admin"
);

// ฟังเหตุการณ์ที่แจ้งว่าเชื่อมต่อ MongoDB สำเร็จ
mongoose.connection.on(
    "connected",
    // แสดงข้อความยืนยันการเชื่อมต่อฐานข้อมูล
    () => {
        console.log(
            "MongoDB Connected"
        );
    }
);

// ส่ง Promise การเชื่อมต่อกลับไปให้ server.js รอผลก่อนเปิดเซิร์ฟเวอร์
module.exports = connection;
