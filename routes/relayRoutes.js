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


let lastSeen = [...Relay];
let pending = store.loadPending();
let flushing = false;

async function InitializeRelayState() {
    const saved = store.loadState();
    if (Array.isArray(saved) && saved.length === Relay.length) {
        saved.forEach((v, i) => (Relay[i] = v === true));
        lastSeen = [...Relay];
        return;
    }
    const ok = await Promise.race([ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 10000))]);
    if (!ok) return;
    const logs = await RelayLog.find().sort({ createDate: -1, _id: -1 }).select({ zone: 1, status: 1 });
    const done = new Set();
    for (const log of logs) {
        const i = log.zone - 1;
        if (i < 0 || i >= Relay.length || done.has(i)) continue;
        Relay[i] = log.status === 1;
        done.add(i);
    }
    lastSeen = [...Relay];
    store.saveState(Relay);
}

function CollectChanges() {
    let changed = false;
    for (let i = 0; i < Relay.length; i++) {
        if (Relay[i] !== lastSeen[i]) {
            pending.push({ zone: i + 1, status: Relay[i] ? 1 : 0, createDate: new Date() });
            lastSeen[i] = Relay[i];
            changed = true;
        }
    }
    if (changed) { store.saveState(Relay); store.savePending(pending); }
}

async function FlushPending() {
    if (flushing || pending.length === 0 || mongoose.connection.readyState !== 1) return;
    flushing = true;
    const batch = pending.slice();
    try {
        await RelayLog.insertMany(batch);
        pending = pending.slice(batch.length);
        store.savePending(pending);
    } catch (err) {
        console.error("Failed to save relay changes:", err.message);
    } finally { flushing = false; }
}

function StartRelayMonitor() {
    gpio.start();
    gpio.write(Relay);
    setInterval(() => { CollectChanges(); FlushPending(); }, 500);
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
