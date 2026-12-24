"use strict";

const crypto = require("crypto");

const COOKIE_NAME = "sh_session";
const SESSION_MS = 7 * 24 * 60 * 60 * 1000; // อยู่ได้ 7 วัน
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 15 * 60 * 1000;

const username = process.env.AUTH_USER || "admin";
const password = process.env.AUTH_PASSWORD || "";
const secret = process.env.SESSION_SECRET || "";
const apiKey = process.env.API_KEY || "";

// ตรวจว่าตั้งค่าใน .env ครบและแข็งแรงพอ ถ้าไม่ครบให้ throw เพื่อไม่ให้เซิร์ฟเวอร์เปิดแบบไม่มีรหัส
function assertConfig() {
    if (password.length < 8) {
        throw new Error("AUTH_PASSWORD ต้องตั้งใน .env และยาวอย่างน้อย 8 ตัวอักษร");
    }
    if (secret.length < 32) {
        throw new Error("SESSION_SECRET ต้องตั้งใน .env และยาวอย่างน้อย 32 ตัวอักษร");
    }
    if (apiKey && apiKey.length < 16) {
        throw new Error("API_KEY ถ้าตั้งต้องยาวอย่างน้อย 16 ตัวอักษร");
    }
}

// เทียบข้อความแบบใช้เวลาคงที่ เพื่อกันการเดาจากเวลาตอบ
function safeEqual(a, b) {
    const ha = crypto.createHash("sha256").update(String(a)).digest();
    const hb = crypto.createHash("sha256").update(String(b)).digest();
    return crypto.timingSafeEqual(ha, hb);
}

function sign(body) {
    return crypto.createHmac("sha256", secret).update(body).digest("base64url");
}

function createToken() {
    const body = Buffer.from(JSON.stringify({ exp: Date.now() + SESSION_MS })).toString("base64url");
    return `${body}.${sign(body)}`;
}

function verifyToken(token) {
    if (typeof token !== "string") return false;
    const [body, sig] = token.split(".");
    if (!body || !sig || !safeEqual(sig, sign(body))) return false;
    try {
        const { exp } = JSON.parse(Buffer.from(body, "base64url").toString());
        return typeof exp === "number" && exp > Date.now();
    } catch {
        return false;
    }
}

function parseCookies(header) {
    const out = {};
    for (const part of String(header || "").split(";")) {
        const i = part.indexOf("=");
        if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    }
    return out;
}

function isAuthenticated(req) {
    const key = req.get("x-api-key");
    if (apiKey && key && safeEqual(key, apiKey)) return true;
    return verifyToken(parseCookies(req.headers.cookie)[COOKIE_NAME]);
}

// ---------- จำกัดการเดารหัสผ่านต่อ IP ----------
const fails = new Map();
setInterval(() => {
    const now = Date.now();
    for (const [ip, rec] of fails) if (now - rec.first > FAIL_WINDOW_MS) fails.delete(ip);
}, 60 * 1000).unref();

function isLocked(ip) {
    const rec = fails.get(ip);
    return !!rec && Date.now() - rec.first < FAIL_WINDOW_MS && rec.count >= MAX_FAILS;
}

function recordFail(ip) {
    const now = Date.now();
    const rec = fails.get(ip);
    if (!rec || now - rec.first >= FAIL_WINDOW_MS) fails.set(ip, { count: 1, first: now });
    else rec.count++;
}

// ---------- handlers ----------
function login(req, res) {
    const ip = req.ip;
    if (isLocked(ip)) {
        return res.status(429).json({ error: "ลองผิดหลายครั้งเกินไป กรุณารอ 15 นาที" });
    }

    const body = req.body || {};
    const okUser = safeEqual(body.username ?? "", username);
    const okPass = safeEqual(body.password ?? "", password);

    if (!(okUser && okPass)) {
        recordFail(ip);
        console.warn(`Login failed from ${ip}`);
        return setTimeout(() => res.status(401).json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }), 500);
    }

    fails.delete(ip);
    res.cookie(COOKIE_NAME, createToken(), {
        httpOnly: true,
        sameSite: "strict",
        secure: req.secure, // เป็น true เมื่อเข้าผ่าน HTTPS (Tailscale Funnel)
        maxAge: SESSION_MS,
        path: "/",
    });
    console.log(`Login OK from ${ip}`);
    res.json({ ok: true });
}

function logout(req, res) {
    res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "strict", secure: req.secure, path: "/" });
    res.json({ ok: true });
}

// ไฟล์ที่เปิดให้คนยังไม่ล็อกอินเห็นได้
const PUBLIC_GET = new Set(["/login.html", "/style.css", "/favicon.ico"]);

function requireAuth(req, res, next) {
    if (req.method === "GET" && PUBLIC_GET.has(req.path)) return next();
    if (isAuthenticated(req)) return next();

    // เปิดหน้าเว็บด้วยเบราว์เซอร์ -> พาไปหน้า login
    if (req.method === "GET" && req.accepts(["json", "html"]) === "html") {
        return res.redirect("/login.html");
    }
    res.status(401).json({ error: "Unauthorized" });
}

module.exports = { assertConfig, login, logout, requireAuth };