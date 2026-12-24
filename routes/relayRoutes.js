// โหลด Express เพื่อสร้างเส้นทาง API สำหรับควบคุม Relay
const express = require("express");
// สร้าง router สำหรับรวม endpoint ของ Relay
const router = express.Router();

// โหลดโมเดลที่ใช้บันทึกและอ่านประวัติการเปลี่ยนสถานะ Relay
const RelayLog = require("../models/relayLog");
const gpio = require("../hardware/gpio");

const mongoose = require("mongoose");
const store = require("../hardware/stateStore");
const { ready } = require("../database/mongoConnection");

// เก็บสถานะ Relay ทั้งห้าตัวในหน่วยความจำ โดยเริ่มต้นเป็นปิดทั้งหมด
let Relay = [false, false, false, false, false];
// เก็บสถานะที่บันทึกลงฐานข้อมูลครั้งล่าสุดเพื่อใช้ตรวจหาความเปลี่ยนแปลง
let Relay_M = [...Relay];

// โหลดสถานะล่าสุดของแต่ละโซนจาก log ตอนเริ่มเซิร์ฟเวอร์ (เรียกครั้งเดียว)
async function InitializeRelayState() {
    // อ่านรายการ log เรียงจากเวลาใหม่ไปเก่า พร้อมใช้รหัสเอกสารตัดสินเมื่อเวลาเท่ากัน
    const logs = await RelayLog
        .find()
        .sort({ createDate: -1, _id: -1 })
        .select({ zone: 1, status: 1 });

    // สร้างชุดเก็บโซนที่ได้อ่านสถานะล่าสุดไปแล้ว
    const initializedZones = new Set();

    // วนอ่าน log ตามลำดับใหม่ไปเก่าเพื่อเลือกสถานะล่าสุดของแต่ละโซน
    for (const log of logs) {
        // แปลงหมายเลขโซนเป็น index ของ array ซึ่งเริ่มนับจากศูนย์
        const index = log.zone - 1;
        // ข้ามข้อมูลโซนที่อยู่นอกช่วงหรือโซนที่เลือกสถานะล่าสุดไปแล้ว
        if (index < 0 || index >= Relay.length || initializedZones.has(index)) {
            continue;
        }

        // ตั้งสถานะในหน่วยความจำตามค่าล่าสุดที่อ่านจากฐานข้อมูล
        Relay[index] = log.status === 1;
        // ทำเครื่องหมายว่าได้ตั้งค่าสถานะล่าสุดให้โซนนี้แล้ว
        initializedZones.add(index);
    }

    // ตั้งค่าที่ใช้เทียบให้ตรงกับสถานะเริ่มต้นที่เพิ่งโหลดมา
    Relay_M = [...Relay];
}

// สร้างข้อความสถานะ
function GetRelayStatus() {

    // แปลงสถานะใน array เป็นข้อความรูปแบบ Relay[n]=On หรือ Off
    return Relay.map((state, index) => {
        // สร้างข้อความสถานะสำหรับ Relay แต่ละตัว
        return `Relay[${index + 1}]=${state ? "On" : "Off"}`;
    // รวมข้อความของทุก Relay เป็นข้อความหลายบรรทัด
    }).join("\n");

}

// ตรวจ Relay เป็นรอบ ๆ และบันทึกเฉพาะโซนที่เปลี่ยน
async function CheckRelayChange() {
    // เตรียมรายการสถานะของโซนที่พบว่ามีการเปลี่ยนแปลง
    const changedZones = [];

    // ตรวจเปรียบเทียบสถานะปัจจุบันกับค่าที่บันทึกครั้งล่าสุดทีละโซน
    for (let index = 0; index < Relay.length; index++) {
        // เพิ่มโซนลงรายการเมื่อสถานะปัจจุบันไม่ตรงกับค่าที่จำไว้
        if (Relay[index] !== Relay_M[index]) {
            // เก็บหมายเลขโซนและแปลงสถานะเป็น 1 หรือ 0 สำหรับฐานข้อมูล
            changedZones.push({
                zone: index + 1,
                status: Relay[index] ? 1 : 0
            });
        }
    }

    // จบการตรวจโดยไม่เขียนฐานข้อมูลเมื่อไม่มีโซนเปลี่ยน
    if (changedZones.length === 0) return false;

    // บันทึกสถานะใหม่ของทุกโซนที่เปลี่ยนลง collection relaylogs
    await RelayLog.insertMany(changedZones);
    // อัปเดตค่าที่ใช้เทียบหลังจากบันทึกฐานข้อมูลสำเร็จ
    Relay_M = [...Relay];
    // แจ้งว่ารอบตรวจนี้พบและบันทึกความเปลี่ยนแปลงแล้ว
    return true;
}

// เริ่มตรวจซ้ำหลังจากโหลดสถานะเริ่มต้นจากฐานข้อมูลแล้ว
function StartRelayMonitor() {
    gpio.start();
    gpio.write(Relay);
    // เรียกตรวจความเปลี่ยนแปลงซ้ำทุก 500 มิลลิวินาทีโดยไม่บล็อก event loop
    setInterval(() => {
        // เรียกฟังก์ชันตรวจแบบ async และดักข้อผิดพลาดจากฐานข้อมูล
        CheckRelayChange().catch((err) => {
            // แสดงสาเหตุเมื่อบันทึกสถานะ Relay ลงฐานข้อมูลไม่สำเร็จ
            console.error("Failed to save relay changes:", err.message);
        });
    // กำหนดช่วงเวลาระหว่างการตรวจแต่ละรอบ
    }, 500);
}

// GET :3000/read
router.get("/read", (req, res) => {

    // ส่งสถานะปัจจุบันของ Relay กลับเป็นข้อความธรรมดา
    res.type("text/plain").send(
        // สร้างข้อความสถานะจากค่าปัจจุบันในหน่วยความจำ
        GetRelayStatus()
    );

});

// GET :3000/log
router.get("/log", async (req, res) => {

    // เริ่มส่วนอ่าน log ที่อาจล้มเหลวจากฐานข้อมูล
    try {

        // อ่าน log ล่าสุดไม่เกิน 100 รายการจาก MongoDB
        const data =
            await RelayLog
                .find()
                .sort({ createDate: -1 })
                .limit(100);

        // ส่งรายการ log กลับไปให้ผู้เรียกในรูปแบบ JSON
        res.json(data);

    }
    // จัดการข้อผิดพลาดขณะอ่าน log จากฐานข้อมูล
    catch (err) {

        // ส่งรหัส HTTP 500 พร้อมข้อความสาเหตุให้ผู้เรียก
        res.status(500).json({
            error: err.message
        });

    }

});

// POST :3000/?Mode=0&Zone=1&Value=1
router.post("/", async (req, res) => {

    // เริ่มจัดการคำสั่งควบคุม Relay และตรวจจับข้อผิดพลาด
    try {

        // อ่านโหมดควบคุมจาก query string และแปลงเป็นตัวเลข
        const Mode = Number(req.query.Mode);
        // อ่านหมายเลขโซนจาก query string และแปลงเป็นตัวเลข
        const Zone = Number(req.query.Zone);
        // อ่านค่าที่ต้องการตั้งจาก query string และแปลงเป็นตัวเลข
        const Value = Number(req.query.Value);

        // Mode 0 : ควบคุม Relay รายตัว
        if (Mode === 0) {

            // ตรวจว่าโซนเป็นจำนวนเต็มระหว่าง 1 ถึง 5
            if (
                !Number.isInteger(Zone) ||
                Zone < 1 ||
                Zone > 5
            ) {
                // ปฏิเสธคำสั่งและส่ง HTTP 400 เมื่อหมายเลขโซนไม่ถูกต้อง
                return res
                    .status(400)
                    .send("Invalid Zone");
            }

            // ตรวจว่าค่าสถานะที่ส่งมาเป็น 0 หรือ 1 เท่านั้น
            if (
                Value !== 0 &&
                Value !== 1
            ) {
                // ปฏิเสธคำสั่งและส่ง HTTP 400 เมื่อค่าสถานะไม่ถูกต้อง
                return res
                    .status(400)
                    .send("Invalid Value");
            }

            // แปลงหมายเลขโซนเป็น index ของ array
            const index = Zone - 1;
            // แปลงค่า 1 เป็นเปิด และ 0 เป็นปิด
            const nextState = Value === 1;

            // เปลี่ยนสถานะ Relay ในหน่วยความจำ โดย monitor จะบันทึกเมื่อพบความเปลี่ยนแปลง
            Relay[index] = nextState;

        }

        // Mode 1 : ควบคุม Relay ทั้งหมด
        else if (
            // รับโหมดควบคุมทั้งหมดเมื่อ Mode เป็น 1
            Mode === 1 &&
            // กำหนด Zone 30 เป็นรหัสสั่ง Relay ทุกตัว
            Zone === 30
        ) {

            // เตรียมตัวแปรเก็บสถานะที่ต้องตั้งให้ Relay ทั้งหมด
            let nextState;

            // ตั้งสถานะเปิดเมื่อ Value เท่ากับ 1
            if (Value === 1) {
                nextState = true;
            }
            // ตั้งสถานะปิดเมื่อ Value เท่ากับ 0
            else if (Value === 0) {
                nextState = false;
            }
            else {
                // ปฏิเสธคำสั่งและส่ง HTTP 400 หากค่าไม่ใช่ 0 หรือ 1
                return res
                    .status(400)
                    .send("Invalid Value");
            }

            // เปลี่ยนสถานะของ Relay ทั้งห้าตัวให้เป็นค่าเดียวกัน
            Relay.fill(nextState);

        }

        else {

            // ปฏิเสธ Mode หรือ Zone ที่ไม่รองรับ
            return res
                .status(400)
                .send(
                    "Invalid Mode / Zone"
                );

        }
        gpio.write(Relay);
        // ส่งผลคำสั่งและสถานะปัจจุบันกลับเป็น JSON
        res.json({           
            // แจ้งให้ไคลเอนต์ทราบว่าการบันทึกจะเกิดในรอบ monitor
            changed: false,
            // แนบข้อความสถานะ Relay ล่าสุดไปกับผลลัพธ์
            status: GetRelayStatus()

        });

    }
    // จัดการข้อผิดพลาดที่เกิดระหว่างประมวลผลคำสั่ง POST
    catch (err) {

        // ส่งรหัส HTTP 500 พร้อมข้อความข้อผิดพลาดกลับไป
        res.status(500).json({
            error: err.message
        });

    }

});

// ส่งออก router และฟังก์ชันเริ่มต้นสถานะ/ตัวตรวจให้ server.js เรียกใช้
module.exports = { router, InitializeRelayState, StartRelayMonitor };
