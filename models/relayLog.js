// โหลด Mongoose เพื่อสร้าง schema และ model สำหรับบันทึก Relay
const mongoose = require("mongoose");

// สร้าง schema เพื่อกำหนดรูปแบบเอกสาร log ของ Relay
const RelayLogSchema =
// กำหนดชื่อฟิลด์และชนิดข้อมูลที่จะเก็บในแต่ละเอกสาร
new mongoose.Schema({

    // เก็บหมายเลขโซนของ Relay
    zone: Number,

    // เก็บสถานะ Relay โดย 1 คือเปิด และ 0 คือปิด
    status: Number,

    // เก็บวันเวลาที่สร้างรายการ โดยตั้งเวลาปัจจุบันให้อัตโนมัติ
    createDate: {
        // ระบุว่าค่าของฟิลด์นี้เป็นวันและเวลา
        type: Date,
        // ใช้เวลาปัจจุบันเป็นค่าเริ่มต้นเมื่อสร้าง log
        default: Date.now
    }

});

// สร้างและส่งออกโมเดล RelayLog ซึ่ง Mongoose เก็บใน collection relaylogs
module.exports =
mongoose.model(
    "RelayLog",
    RelayLogSchema
);
