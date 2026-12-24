// เปิดโหมด JavaScript เข้มงวดเพื่อช่วยจับข้อผิดพลาดในการเขียนโค้ด
"use strict";

// กำหนดจำนวน Relay ที่แสดงบนหน้าเว็บ
const relayCount = 5;
// เก็บ element ที่ใช้เป็นพื้นที่วางปุ่ม Relay
const container = document.getElementById("relay-container");
// เก็บ element ที่ใช้แสดงสถานะการเชื่อมต่อ
const statusElement = document.getElementById("status");

// วนสร้างปุ่มควบคุม Relay ให้ครบตามจำนวนที่กำหนด
for (let id = 1; id <= relayCount; id++) {
    // สร้าง element ปุ่ม HTML สำหรับ Relay หนึ่งตัว
    const button = document.createElement("button");
    // กำหนด class เริ่มต้นให้ปุ่มแสดงสถานะปิด
    button.className = "relay-btn off";
    // เก็บหมายเลข Relay ไว้ใน data attribute ของปุ่ม
    button.dataset.id = id;
    // เก็บสถานะเริ่มต้นของปุ่มเป็นปิด
    button.dataset.state = "false";
    // กำหนดข้อความเริ่มต้นบนปุ่มให้แสดง Relay และ OFF
    button.textContent = `Relay ${id} : OFF`;
    // เรียกฟังก์ชันควบคุม Relay เมื่อผู้ใช้คลิกปุ่ม
    button.addEventListener("click", () => ControlRelay(id, button));
    // เพิ่มปุ่มที่สร้างลงในพื้นที่แสดง Relay
    container.append(button);
}

// ปรับข้อความ สี และสถานะของปุ่ม Relay ตามค่าที่ได้รับ
function RenderRelay(id, state) {
    // ค้นหาปุ่มที่มีหมายเลขตรงกับ Relay ที่ต้องการแสดง
    const button = container.querySelector(`[data-id="${id}"]`);
    // จบการทำงานหากไม่พบปุ่มของ Relay ดังกล่าว
    if (!button) return;

    // บันทึกสถานะปัจจุบันไว้ใน data attribute ของปุ่ม
    button.dataset.state = String(state);
    // เพิ่มหรือลบ class on ตามสถานะของ Relay
    button.classList.toggle("on", state);
    // เพิ่มหรือลบ class off ตามสถานะของ Relay
    button.classList.toggle("off", !state);
    // เปลี่ยนข้อความบนปุ่มให้ตรงกับสถานะปัจจุบัน
    button.textContent = `Relay ${id} : ${state ? "ON" : "OFF"}`;
}

// อ่านสถานะ Relay ปัจจุบันจากเซิร์ฟเวอร์และอัปเดตหน้าเว็บ
async function ReadRelay() {
    // ขอข้อมูลสถานะจาก endpoint /read และไม่ใช้ cache ของเบราว์เซอร์
    const response = await fetch("/read", { cache: "no-store" });
        if (response.status === 401) { location.href = "/login.html"; return; }
    // แจ้งข้อผิดพลาดหากเซิร์ฟเวอร์ตอบกลับด้วยสถานะ HTTP ที่ไม่สำเร็จ
    if (!response.ok) throw new Error(`GET /read: HTTP ${response.status}`);

    // อ่านเนื้อหาสถานะจาก response ในรูปแบบข้อความ
    const data = await response.text();
    // แยกบรรทัดข้อความเพื่อดึงหมายเลข Relay และค่า On หรือ Off
    const states = [...data.matchAll(/^Relay\[(\d+)\]=(On|Off)$/gm)];
    // ตรวจว่าจำนวนสถานะที่ได้รับตรงกับจำนวน Relay ที่หน้าเว็บรองรับ
    if (states.length !== relayCount) throw new Error("Invalid relay status response");

    // อัปเดตปุ่มแต่ละตัวตามสถานะที่อ่านได้จากเซิร์ฟเวอร์
    states.forEach(([, id, value]) => RenderRelay(Number(id), value === "On"));
    // แสดงว่าหน้าเว็บเชื่อมต่อกับเซิร์ฟเวอร์ได้
    statusElement.textContent = "Connected";
}

// ส่งคำสั่งสลับสถานะ Relay เมื่อผู้ใช้กดปุ่ม
async function ControlRelay(id, button) {
    // ปิดการกดปุ่มชั่วคราวระหว่างรอคำสั่งทำงาน
    button.disabled = true;
    // เริ่มส่วนทำงานที่อาจเกิดข้อผิดพลาดจากการเชื่อมต่อ
    try {
        // เตรียมพารามิเตอร์สั่งเปลี่ยนสถานะของ Relay ที่เลือก
        const params = new URLSearchParams({ Mode: "0", Zone: String(id), Value: button.dataset.state === "true" ? "0" : "1" });
        // ส่งคำสั่งเปลี่ยนสถานะไปยัง endpoint หลักด้วย POST
        const response = await fetch(`/?${params}`, { method: "POST" });
        if (response.status === 401) { location.href = "/login.html"; return; }
        // แจ้งข้อผิดพลาดหากเซิร์ฟเวอร์ไม่รับคำสั่งสำเร็จ
        if (!response.ok) throw new Error(`POST /: HTTP ${response.status}`);
        // อ่านสถานะล่าสุดหลังส่งคำสั่งเพื่อปรับหน้าเว็บให้ตรงกับเซิร์ฟเวอร์
        await ReadRelay();
    // จัดการข้อผิดพลาดที่เกิดขึ้นระหว่างส่งคำสั่งหรืออ่านสถานะ
    } catch (error) {
        // แสดงสถานะผิดพลาดบนหน้าเว็บ
        statusElement.textContent = "Connection Error";
        // แสดงรายละเอียดข้อผิดพลาดใน console ของเบราว์เซอร์
        console.error(error);
    // ทำงานส่วนนี้ไม่ว่าคำสั่งจะสำเร็จหรือล้มเหลว
    } finally {
        // เปิดให้กดปุ่มได้อีกครั้ง
        button.disabled = false;
    }
}

// อ่านเป็นรอบ ๆ หลังคำขอก่อนหน้าจบ เพื่อไม่ให้ GET ซ้อนกัน
// ตรวจสถานะ Relay ซ้ำตามรอบเวลาและจัดการกรณีเชื่อมต่อล้มเหลว
async function PollRelay() {
    // เริ่มอ่านสถานะจากเซิร์ฟเวอร์
    try {
        // รอให้การอ่านสถานะเสร็จก่อนเริ่มรอบถัดไป
        await ReadRelay();
    // จัดการข้อผิดพลาดจากการอ่านสถานะ
    } catch (error) {
        // แสดงสถานะเชื่อมต่อล้มเหลวบนหน้าเว็บ
        statusElement.textContent = "Connection Error";
        // แสดงรายละเอียดข้อผิดพลาดใน console ของเบราว์เซอร์
        console.error(error);
    // ตั้งเวลาตรวจสถานะครั้งถัดไปไม่ว่าจะอ่านสำเร็จหรือล้มเหลว
    } finally {
        // เรียก PollRelay ใหม่หลังรอหนึ่งวินาที
        setTimeout(PollRelay, 1000);
    }
}

// เริ่มอ่านสถานะ Relay ทันทีเมื่อโหลดสคริปต์หน้าเว็บ
PollRelay();



// ปุ่มออกจากระบบ
const logoutButton = document.createElement("button");
logoutButton.textContent = "Logout";
logoutButton.style.cssText = "position:fixed;top:10px;right:10px;padding:8px 14px;cursor:pointer;";
logoutButton.addEventListener("click", async () => {
    await fetch("/logout", { method: "POST" });
    location.href = "/login.html";
});
document.body.append(logoutButton);