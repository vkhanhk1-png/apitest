#!/usr/bin/env node
/**
 * ============================================================================
 * LC79 SUPER HYBRID AI ANALYZER API SERVER v3.2 (TX & MD5)
 * ============================================================================
 * - Nguồn API TX & MD5: lấy từ Script Tool Robot.js
 * - Thuật toán phân tích: giữ nguyên 100% từ v1-v3.js (SuperHybridAIEngine v3.0)
 * - Giao diện Web 2 chế độ (MD5 & TX) hiển thị chi tiết trên từng phiên
 * - API JSON trả về đầy đủ: Phiên đang dự đoán, Tổng Thắng/Thua, Chuỗi Max
 * ============================================================================
 */

"use strict";

const http = require("node:http");
const https = require("node:https");

const PORT = Number(process.env.PORT) || 3000;
const POLL_INTERVAL_MS = 2000;

// ============================================================================
// NGUỒN API TX & MD5 LẤY TỪ SCRIPT TOOL ROBOT.JS
// ============================================================================
const TX_API_URL = "https://wtx.tele68.com/v1/tx/sessions";
const TX_TOOL_ENDPOINTS = [
    TX_API_URL,
    "https://api.allorigins.win/raw?url=" + encodeURIComponent(TX_API_URL),
    "https://corsproxy.io/?" + encodeURIComponent(TX_API_URL),
    "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(TX_API_URL),
];

const MD5_API_URL = "https://wtxmd52.tele68.com/v1/txmd5";
const MD5_API_LITE_URL =
    "https://wtxmd52.tele68.com/v1/txmd5/lite-sessions?cp=R&cl=R&pf=web&at=405f18b5220fdd5674e8bb74bd0d5d14";
const MD5_TOOL_ENDPOINTS = [
    MD5_API_LITE_URL,
    `${MD5_API_URL}/sessions?cp=R&cl=R&pf=web&at=405f18b5220fdd5674e8bb74bd0d5d14`,
    `${MD5_API_URL}/sessions?cp=R&cl=R&pf=web&at=`,
    `${MD5_API_URL}/sessions`,
    "https://api.allorigins.win/raw?url=" + encodeURIComponent(`${MD5_API_URL}/sessions`),
    "https://corsproxy.io/?" + encodeURIComponent(`${MD5_API_URL}/sessions`),
    "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(`${MD5_API_URL}/sessions`),
];

function httpRequestJson(targetUrl, options = {}) {
    if (typeof globalThis.fetch === "function") {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), options.timeout || 10000);
        return globalThis.fetch(targetUrl, {
            ...options,
            signal: controller.signal,
            cache: "no-store",
        })
            .then(async res => {
                clearTimeout(timer);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const text = await res.text();
                let parsed = JSON.parse(text);
                if (typeof parsed === "string") parsed = JSON.parse(parsed);
                return parsed;
            })
            .catch(err => {
                clearTimeout(timer);
                throw err;
            });
    }
    return new Promise((resolve, reject) => {
        const parsed = new URL(targetUrl);
        const client = parsed.protocol === "https:" ? https : http;
        const req = client.request(
            {
                hostname: parsed.hostname,
                port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
                path: parsed.pathname + parsed.search,
                method: options.method || "GET",
                headers: options.headers || {},
                timeout: options.timeout || 10000,
            },
            res => {
                let raw = "";
                res.setEncoding("utf8");
                res.on("data", chunk => { raw += chunk; });
                res.on("end", () => {
                    if (res.statusCode < 200 || res.statusCode >= 300) {
                        return reject(new Error(`HTTP ${res.statusCode}`));
                    }
                    try {
                        let json = JSON.parse(raw);
                        if (typeof json === "string") json = JSON.parse(json);
                        resolve(json);
                    } catch (err) {
                        reject(err);
                    }
                });
            }
        );
        req.on("error", reject);
        req.on("timeout", () => { req.destroy(new Error("Request timeout")); });
        if (options.body) req.write(options.body);
        req.end();
    });
}


// ============================================================================
// HỆ THỐNG CẬP NHẬT THUẬT TOÁN ĐỘNG QUA BOT TELEGRAM (THỰC TẾ - ZERO DEPENDENCY)
// ============================================================================
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "9013837087:AAELU9doaUUa7YzSAAr0zqj0h17USYiLbzM";
const TELEGRAM_API_BASE = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}`;
const TELEGRAM_FILE_BASE = `https://api.telegram.org/file/bot${TELEGRAM_BOT_TOKEN}`;

// Nếu muốn giới hạn chỉ Admin cụ thể được quyền upload thuật toán, điền ID vào env TELEGRAM_ADMIN_IDS="12345,67890"
// Mặc định để trống = ai nhắn trực tiếp cho bot này cũng dùng được.
const TELEGRAM_ADMIN_IDS = (process.env.TELEGRAM_ADMIN_IDS || "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);

const ALGO_STORAGE_DIR = path.join(__dirname, "algorithms_data");
const ACTIVE_ALGO_FILE = path.join(ALGO_STORAGE_DIR, "active_algorithm.js");
const BACKUP_ALGO_FILE = path.join(ALGO_STORAGE_DIR, "backup_algorithm.js");
const ALGO_META_FILE = path.join(ALGO_STORAGE_DIR, "algo_meta.json");
const DEFAULT_ALGO_PATH = path.join(__dirname, "default_algorithm.js");

const DEFAULT_ALGORITHM_SOURCE = fs.readFileSync(DEFAULT_ALGO_PATH, "utf8");

let activeAlgorithmRuntime = {
    sourceName: "default_algorithm.js (SuperHybridAIEngine v3.0 gốc)",
    updatedAt: new Date().toISOString(),
    updatedBy: "system",
    mode: "native_index_js",
    engineTypeDesc: "Class SuperHybridAIEngine",
    exports: null,
    factory: null,
};

function ensureAlgoStorageDir() {
    if (!fs.existsSync(ALGO_STORAGE_DIR)) {
        fs.mkdirSync(ALGO_STORAGE_DIR, { recursive: true });
    }
}

function createActiveEngineInstance() {
    if (typeof activeAlgorithmRuntime.factory === "function") {
        return activeAlgorithmRuntime.factory();
    }
    const res = compileAndValidateAlgorithm(DEFAULT_ALGORITHM_SOURCE, "default_algorithm.js");
    if (!res.ok) {
        throw new Error("Không thể khởi tạo thuật toán mặc định: " + res.error);
    }
    activeAlgorithmRuntime.factory = res.engineFactory;
    activeAlgorithmRuntime.exports = res.compiledExports;
    return res.engineFactory();
}

/**
 * Tách phần thuật toán từ file user tải lên Telegram:
 * - Trường hợp 1: User tải lên chính file `index.js` cũ nhưng đã thay phần thuật toán mới (giữ nguyên các cơ chế server/API/ChannelAnalyzer).
 *   Hệ thống tự động cắt đúng khối thuật toán từ sau `httpRequestJson` đến trước `normalizeApiPayload` / `class ChannelAnalyzer`.
 * - Trường hợp 2: User tải lên file thuật toán rời (`.js` hoặc `.txt`) chứa `class SuperHybridAIEngine` hoặc hàm `predictTaiXiuClassic` / `predict` / `analyze`.
 * - Trường hợp 3: User tải lên file `.zip` chứa `index.js` mới -> tự động giải nén lấy `index.js` bên trong để trích xuất thuật toán.
 */
function extractAlgorithmSectionFromUploadedFile(rawCode) {
    let code = String(rawCode || "").replace(/^\uFEFF/, "");
    code = code.replace(/^#!.*\r?\n/, "");

    const isFullIndexJs =
        code.includes("class ChannelAnalyzer") &&
        code.includes("http.createServer");

    if (isFullIndexJs) {
        let startIdx = code.indexOf("// THUẬT TOÁN PHÂN TÍCH");
        if (startIdx === -1) {
            startIdx = code.indexOf("const MAX_STORE_ROUNDS");
        }
        if (startIdx === -1) {
            const featIdx = code.indexOf("function extractFeatures");
            startIdx = featIdx !== -1 ? featIdx : -1;
        }
        if (startIdx === -1) {
            // Tìm sau hàm httpRequestJson
            const reqIdx = code.indexOf("function httpRequestJson");
            if (reqIdx !== -1) {
                const afterReq = code.indexOf("\n}\n", reqIdx);
                if (afterReq !== -1) startIdx = afterReq + 3;
            }
        }
        if (startIdx === -1) startIdx = 0;

        let endIdx = code.indexOf("// BỘ ĐIỀU PHỐI PHÂN TÍCH REALTIME");
        if (endIdx === -1) {
            endIdx = code.indexOf("function normalizeApiPayload");
        }
        if (endIdx === -1) {
            endIdx = code.indexOf("class ChannelAnalyzer");
        }

        if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
            return {
                extractedCode: code.slice(startIdx, endIdx).trim() + "\n",
                detectedFormat: "full_index_js",
            };
        }
    }

    const serverPos = code.indexOf("const server = http.createServer");
    if (serverPos !== -1) {
        code = code.slice(0, serverPos);
    }

    return {
        extractedCode: code.trim() + "\n",
        detectedFormat: "standalone_algorithm_js",
    };
}

/**
 * Chuẩn hóa kết quả đầu ra của bất kỳ thuật toán nào sang schema chuẩn 100% của hệ thống
 */
function normalizePredictionOutput(rawOut, chronoAll) {
    if (!rawOut || typeof rawOut !== "object") {
        throw new Error("Thuật toán trả về dữ liệu rỗng hoặc không phải Object.");
    }

    let rawPred = null;
    const cand = String(
        rawOut.rawPrediction ||
        rawOut.prediction ||
        rawOut.du_doan ||
        rawOut.side ||
        rawOut.pred ||
        rawOut.result ||
        ""
    ).trim().toUpperCase();

    if (cand === "T" || cand === "TAI" || cand === "TÀI") rawPred = "T";
    else if (cand === "X" || cand === "XIU" || cand === "XỈU") rawPred = "X";
    else if (typeof rawOut.tai_pct === "number" && typeof rawOut.xiu_pct === "number") {
        rawPred = rawOut.tai_pct >= rawOut.xiu_pct ? "T" : "X";
    } else if (typeof rawOut.prob_t === "number") {
        rawPred = rawOut.prob_t >= 0.5 ? "T" : "X";
    }

    if (rawPred !== "T" && rawPred !== "X") {
        throw new Error(
            `Không xác định được dự đoán TÀI/XỈU từ thuật toán (output: ${JSON.stringify(rawOut).slice(0, 160)}).`
        );
    }

    let conf = Number(
        rawOut.confidence ??
        rawOut.do_tin_cay ??
        (rawPred === "T" ? rawOut.tai_pct : rawOut.xiu_pct) ??
        60
    );
    if (!Number.isFinite(conf)) conf = 60;
    if (conf > 0 && conf <= 1) conf = Math.round(conf * 100);
    conf = Math.max(50, Math.min(99, Math.round(conf)));

    let taiPct = Number(rawOut.tai_pct ?? rawOut.ty_le_tai);
    let xiuPct = Number(rawOut.xiu_pct ?? rawOut.ty_le_xiu);
    if (!Number.isFinite(taiPct) || !Number.isFinite(xiuPct)) {
        taiPct = rawPred === "T" ? conf : (100 - conf);
        xiuPct = 100 - taiPct;
    } else {
        taiPct = Math.round(taiPct);
        xiuPct = 100 - taiPct;
    }

    const probT = Number.isFinite(Number(rawOut.prob_t))
        ? Number(rawOut.prob_t)
        : +(taiPct / 100).toFixed(4);
    const probX = Number.isFinite(Number(rawOut.prob_x))
        ? Number(rawOut.prob_x)
        : +(1 - probT).toFixed(4);

    const bridgeName = String(
        rawOut.bridge_name ||
        rawOut.cau ||
        rawOut.pattern ||
        "Thuật toán Custom (Telegram)"
    );
    const isTooBad = Boolean(rawOut.is_too_bad ?? rawOut.cau_xau ?? false);
    const sideText = rawPred === "T" ? "Tài" : "Xỉu";
    const adviceStatus = String(
        rawOut.advice_status ||
        rawOut.khuyen_nghi ||
        (isTooBad
            ? `⚠️ CẦU XẤU - KHÔNG NÊN THEO (${bridgeName})`
            : `✅ CẦU ĐẸP - CÓ THỂ THEO (${sideText} · ${conf}%)`)
    );
    const algos = Array.isArray(rawOut.algos)
        ? rawOut.algos.map(String)
        : (Array.isArray(rawOut.thuat_toan) ? rawOut.thuat_toan.map(String) : [bridgeName]);

    const valsTail = Array.isArray(chronoAll)
        ? chronoAll.slice(-4).map(r => (r.tx === "T" ? "t" : "x")).join("")
        : "";

    return {
        prediction: rawPred === "T" ? "tai" : "xiu",
        rawPrediction: rawPred,
        confidence: conf,
        tai_pct: taiPct,
        xiu_pct: xiuPct,
        prob_t: probT,
        prob_x: probX,
        score_t: Number.isFinite(Number(rawOut.score_t)) ? Number(rawOut.score_t) : +(taiPct / 50).toFixed(2),
        score_x: Number.isFinite(Number(rawOut.score_x)) ? Number(rawOut.score_x) : +(xiuPct / 50).toFixed(2),
        streak: Number.isFinite(Number(rawOut.streak)) ? Number(rawOut.streak) : 0,
        pattern: String(rawOut.pattern || valsTail),
        bridge_name: bridgeName,
        is_too_bad: isTooBad,
        advice_status: adviceStatus,
        algos,
    };
}

/**
 * Kiểm tra cú pháp, biên dịch trong VM Sandbox và chạy test thực tế 40 phiên
 * trước khi cho phép thay thuật toán.
 */
function compileAndValidateAlgorithm(rawUploadedCode, fileName = "uploaded.js") {
    const { extractedCode, detectedFormat } = extractAlgorithmSectionFromUploadedFile(rawUploadedCode);

    if (!extractedCode || extractedCode.trim().length < 40) {
        return {
            ok: false,
            error: "File tải lên quá ngắn hoặc không tìm thấy mã thuật toán hợp lệ.",
        };
    }

    const wrappedScript = `
        "use strict";
        const module = { exports: {} };
        const exports = module.exports;
        ${extractedCode}
        ;
        const __resolved = {
            SuperHybridAIEngine: typeof SuperHybridAIEngine !== "undefined" ? SuperHybridAIEngine : (module.exports && module.exports.SuperHybridAIEngine),
            predictTaiXiuClassic: typeof predictTaiXiuClassic !== "undefined" ? predictTaiXiuClassic : (module.exports && module.exports.predictTaiXiuClassic),
            predict: typeof predict === "function" ? predict : (module.exports && typeof module.exports.predict === "function" ? module.exports.predict : (typeof module.exports === "function" ? module.exports : null)),
            analyze: typeof analyze === "function" ? analyze : (module.exports && typeof module.exports.analyze === "function" ? module.exports.analyze : null),
            extractFeatures: typeof extractFeatures !== "undefined" ? extractFeatures : (module.exports && module.exports.extractFeatures),
            detectPatternType: typeof detectPatternType !== "undefined" ? detectPatternType : (module.exports && module.exports.detectPatternType),
            predictFromPattern: typeof predictFromPattern !== "undefined" ? predictFromPattern : (module.exports && module.exports.predictFromPattern),
        };
        __resolved;
    `;

    let compiledExports;
    try {
        const sandbox = {
            console: { log: () => {}, warn: () => {}, error: () => {} },
            Math,
            Date,
            JSON,
            Array,
            Object,
            String,
            Number,
            Boolean,
            RegExp,
            Map,
            Set,
            Promise,
            Buffer,
            crypto,
            require: (modName) => {
                const allowed = new Set(["node:crypto", "crypto", "node:util", "util"]);
                if (allowed.has(modName)) return require(modName);
                throw new Error(`Module '${modName}' không được phép trong sandbox thuật toán.`);
            },
        };
        vm.createContext(sandbox);
        const script = new vm.Script(wrappedScript, { filename: fileName });
        compiledExports = script.runInContext(sandbox, { timeout: 3000 });
    } catch (err) {
        return {
            ok: false,
            error: `Lỗi cú pháp / biên dịch JavaScript: ${err.message}`,
        };
    }

    let engineFactory = null;
    let engineTypeDesc = "";

    if (typeof compiledExports.SuperHybridAIEngine === "function") {
        engineTypeDesc = "Class SuperHybridAIEngine";
        engineFactory = () => {
            const inst = new compiledExports.SuperHybridAIEngine();
            return {
                updateActual(actualTx, predictedTx = null) {
                    if (typeof inst.updateActual === "function") {
                        inst.updateActual(actualTx, predictedTx);
                    }
                },
                predict(chronoAll) {
                    const out = inst.predict(chronoAll);
                    return normalizePredictionOutput(out, chronoAll);
                },
            };
        };
    } else if (typeof compiledExports.predictTaiXiuClassic === "function") {
        engineTypeDesc = "Hàm predictTaiXiuClassic(history)";
        engineFactory = () => ({
            updateActual() {},
            predict(chronoAll) {
                const out = compiledExports.predictTaiXiuClassic(chronoAll);
                return normalizePredictionOutput(out, chronoAll);
            },
        });
    } else if (typeof compiledExports.predict === "function") {
        engineTypeDesc = "Hàm predict(history)";
        engineFactory = () => ({
            updateActual() {},
            predict(chronoAll) {
                const out = compiledExports.predict(chronoAll);
                return normalizePredictionOutput(out, chronoAll);
            },
        });
    } else if (typeof compiledExports.analyze === "function") {
        engineTypeDesc = "Hàm analyze(history)";
        engineFactory = () => ({
            updateActual() {},
            predict(chronoAll) {
                const out = compiledExports.analyze(chronoAll);
                return normalizePredictionOutput(out, chronoAll);
            },
        });
    } else {
        return {
            ok: false,
            error:
                "Không tìm thấy điểm vào thuật toán hợp lệ. File cần có `class SuperHybridAIEngine` (có method `predict(history)`), hoặc hàm `predictTaiXiuClassic(history)` / `predict(history)` / `analyze(history)`.",
        };
    }

    // Kiểm thử chạy thật với 40 phiên xúc xắc giả lập
    try {
        const sampleHistory = [];
        const samplePatterns = [
            [6, 5, 4], [2, 3, 1], [5, 5, 3], [1, 2, 3], [4, 4, 4],
            [6, 6, 2], [1, 1, 4], [3, 4, 5], [2, 2, 3], [6, 4, 3],
        ];
        for (let i = 0; i < 40; i++) {
            const dice = samplePatterns[i % samplePatterns.length];
            const total = dice[0] + dice[1] + dice[2];
            sampleHistory.push({
                session: 2000000 + i,
                dice,
                total,
                result: total >= 11 ? "TAI" : "XIU",
                tx: total >= 11 ? "T" : "X",
            });
        }

        const testEngine = engineFactory();
        const pred1 = testEngine.predict(sampleHistory.slice(0, 39));
        testEngine.updateActual(sampleHistory[39].tx, pred1.rawPrediction);
        const pred2 = testEngine.predict(sampleHistory);

        if (!pred2 || (pred2.rawPrediction !== "T" && pred2.rawPrediction !== "X")) {
            return {
                ok: false,
                error: "Kiểm thử thất bại: Thuật toán không trả về dự đoán TÀI (T) hoặc XỈU (X) hợp lệ.",
            };
        }

        return {
            ok: true,
            detectedFormat,
            engineTypeDesc,
            extractedCode,
            compiledExports,
            engineFactory,
            sampleTest: {
                prediction: pred2.rawPrediction === "T" ? "TÀI" : "XỈU",
                confidence: pred2.confidence,
                bridge_name: pred2.bridge_name,
            },
        };
    } catch (err) {
        return {
            ok: false,
            error: `Thuật toán bị lỗi khi chạy kiểm thử dữ liệu thực tế: ${err.message}`,
        };
    }
}

/**
 * Đóng gói file ZIP hoàn thiện (không phụ thuộc lệnh zip ngoài - tự tạo chuẩn PKZIP bằng zlib Node.js)
 * Tệp ZIP gồm đầy đủ: index.js (chứa thuật toán mới + giữ nguyên 100% cơ chế cũ), default_algorithm.js, package.json, render.yaml, README.md
 */
function createZipArchiveBuffer(filesMap) {
    const zlib = require("node:zlib");
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        crcTable[n] = c >>> 0;
    }
    function crc32(buf) {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++) {
            c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
        }
        return (c ^ 0xffffffff) >>> 0;
    }

    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    for (const [entryName, content] of Object.entries(filesMap)) {
        const nameBuf = Buffer.from(entryName, "utf8");
        const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), "utf8");
        const compressedBuf = zlib.deflateRawSync(rawBuf, { level: 6 });
        const checksum = crc32(rawBuf);

        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
        localHeader.writeUInt16LE(20, 4);         // Version needed
        localHeader.writeUInt16LE(0x0800, 6);     // UTF-8 filename flag
        localHeader.writeUInt16LE(8, 8);          // Compression method: Deflate
        localHeader.writeUInt16LE(0, 10);         // Mod time
        localHeader.writeUInt16LE(0x0021, 12);    // Mod date
        localHeader.writeUInt32LE(checksum, 14);
        localHeader.writeUInt32LE(compressedBuf.length, 18);
        localHeader.writeUInt32LE(rawBuf.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);

        localChunks.push(localHeader, nameBuf, compressedBuf);

        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
        centralHeader.writeUInt16LE(20, 4);
        centralHeader.writeUInt16LE(20, 6);
        centralHeader.writeUInt16LE(0x0800, 8);
        centralHeader.writeUInt16LE(8, 10);
        centralHeader.writeUInt16LE(0, 12);
        centralHeader.writeUInt16LE(0x0021, 14);
        centralHeader.writeUInt32LE(checksum, 16);
        centralHeader.writeUInt32LE(compressedBuf.length, 20);
        centralHeader.writeUInt32LE(rawBuf.length, 24);
        centralHeader.writeUInt16LE(nameBuf.length, 28);
        centralHeader.writeUInt16LE(0, 30);
        centralHeader.writeUInt16LE(0, 32);
        centralHeader.writeUInt16LE(0, 34);
        centralHeader.writeUInt16LE(0, 36);
        centralHeader.writeUInt32LE(0, 38);
        centralHeader.writeUInt32LE(offset, 42);

        centralChunks.push(centralHeader, nameBuf);
        offset += localHeader.length + nameBuf.length + compressedBuf.length;
    }

    const centralDirBuf = Buffer.concat(centralChunks);
    const entryCount = Object.keys(filesMap).length;
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entryCount, 8);
    eocd.writeUInt16LE(entryCount, 10);
    eocd.writeUInt32LE(centralDirBuf.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localChunks, centralDirBuf, eocd]);
}

function buildCompletePackageZip(algorithmCodeToEmbed) {
    ensureAlgoStorageDir();
    const currentIndexJs = fs.readFileSync(__filename, "utf8");
    const filesMap = {
        "index.js": currentIndexJs,
        "default_algorithm.js": algorithmCodeToEmbed,
    };
    for (const extraFile of ["package.json", "render.yaml", "README.md"]) {
        const srcPath = path.join(__dirname, extraFile);
        if (fs.existsSync(srcPath)) {
            filesMap[extraFile] = fs.readFileSync(srcPath);
        }
    }

    const zipBuffer = createZipArchiveBuffer(filesMap);
    const zipFileName = `api_lc79_tt_updated_${Date.now()}.zip`;
    const zipPath = path.join(ALGO_STORAGE_DIR, zipFileName);

    for (const f of fs.readdirSync(ALGO_STORAGE_DIR)) {
        if (f.startsWith("api_lc79_tt_updated_") && f.endsWith(".zip")) {
            try { fs.unlinkSync(path.join(ALGO_STORAGE_DIR, f)); } catch (_) {}
        }
    }

    fs.writeFileSync(zipPath, zipBuffer);
    return { zipPath, zipFileName, zipBuffer };
}

/**
 * Thay thế thuật toán thật sự đang chạy trên Server + lưu đĩa + trả về file ZIP hoàn thiện
 */
function applyNewAlgorithmAndBuildZip(rawUploadedCode, originalFileName, updatedByLabel) {
    const check = compileAndValidateAlgorithm(rawUploadedCode, originalFileName);
    if (!check.ok) {
        return check;
    }

    ensureAlgoStorageDir();

    if (fs.existsSync(ACTIVE_ALGO_FILE)) {
        fs.copyFileSync(ACTIVE_ALGO_FILE, BACKUP_ALGO_FILE);
    } else {
        fs.writeFileSync(BACKUP_ALGO_FILE, DEFAULT_ALGORITHM_SOURCE, "utf8");
    }

    fs.writeFileSync(ACTIVE_ALGO_FILE, check.extractedCode, "utf8");
    // Đồng bộ luôn vào default_algorithm.js để khi redeploy từ mã nguồn vẫn giữ thuật toán mới nhất
    fs.writeFileSync(DEFAULT_ALGO_PATH, check.extractedCode, "utf8");

    const nowIso = new Date().toISOString();
    activeAlgorithmRuntime = {
        sourceName: originalFileName,
        updatedAt: nowIso,
        updatedBy: updatedByLabel,
        mode: check.detectedFormat,
        engineTypeDesc: check.engineTypeDesc,
        exports: check.compiledExports,
        factory: check.engineFactory,
    };

    fs.writeFileSync(
        ALGO_META_FILE,
        JSON.stringify(
            {
                sourceName: activeAlgorithmRuntime.sourceName,
                updatedAt: activeAlgorithmRuntime.updatedAt,
                updatedBy: activeAlgorithmRuntime.updatedBy,
                mode: activeAlgorithmRuntime.mode,
                engineTypeDesc: activeAlgorithmRuntime.engineTypeDesc,
            },
            null,
            2
        ),
        "utf8"
    );

    // Hot-reload ngay lập tức vào cả 2 bộ phân tích TX và MD5 đang chạy
    if (typeof analyzers !== "undefined") {
        for (const ch of Object.values(analyzers)) {
            ch.engine = check.engineFactory();
            ch.prediction = null;
            ch.lastPredictedSession = null;
            ch.lastPredictedSide = null;
        }
    }

    const zipBuildInfo = buildCompletePackageZip(check.extractedCode);

    return {
        ...check,
        zipPath: zipBuildInfo.zipPath,
        zipFileName: zipBuildInfo.zipFileName,
        zipBuffer: zipBuildInfo.zipBuffer,
        updatedAt: nowIso,
    };
}

function rollbackAlgorithmAndBuildZip(updatedByLabel) {
    ensureAlgoStorageDir();
    let targetCode = DEFAULT_ALGORITHM_SOURCE;
    let sourceLabel = "default_algorithm.js (Thuật toán gốc)";

    if (fs.existsSync(BACKUP_ALGO_FILE)) {
        targetCode = fs.readFileSync(BACKUP_ALGO_FILE, "utf8");
        sourceLabel = "backup_algorithm.js (Bản sao lưu trước đó)";
    }

    return applyNewAlgorithmAndBuildZip(targetCode, sourceLabel, updatedByLabel);
}

function loadSavedAlgorithmOnBoot() {
    try {
        if (fs.existsSync(ACTIVE_ALGO_FILE)) {
            const savedCode = fs.readFileSync(ACTIVE_ALGO_FILE, "utf8");
            let meta = {};
            if (fs.existsSync(ALGO_META_FILE)) {
                meta = JSON.parse(fs.readFileSync(ALGO_META_FILE, "utf8"));
            }
            const res = compileAndValidateAlgorithm(savedCode, meta.sourceName || "active_algorithm.js");
            if (res.ok) {
                activeAlgorithmRuntime = {
                    sourceName: meta.sourceName || "active_algorithm.js",
                    updatedAt: meta.updatedAt || new Date().toISOString(),
                    updatedBy: meta.updatedBy || "saved_disk",
                    mode: res.detectedFormat,
                    engineTypeDesc: res.engineTypeDesc,
                    exports: res.compiledExports,
                    factory: res.engineFactory,
                };
                console.log(`[ALGO-MANAGER] Đã nạp thuật toán đã lưu: ${activeAlgorithmRuntime.sourceName}`);
                return;
            }
        }
    } catch (err) {
        console.error("[ALGO-MANAGER] Lỗi nạp thuật toán đã lưu, dùng mặc định:", err.message);
    }

    const defRes = compileAndValidateAlgorithm(DEFAULT_ALGORITHM_SOURCE, "default_algorithm.js");
    if (defRes.ok) {
        activeAlgorithmRuntime.factory = defRes.engineFactory;
        activeAlgorithmRuntime.exports = defRes.compiledExports;
        activeAlgorithmRuntime.engineTypeDesc = defRes.engineTypeDesc;
    }
}

loadSavedAlgorithmOnBoot();

// ============================================================================
// TELEGRAM BOT API CLIENT & LONG-POLLING (XỬ LÝ UPLOAD FILE THUẬT TOÁN THẬT)
// ============================================================================
function telegramApiCall(method, payload = {}) {
    return httpRequestJson(`${TELEGRAM_API_BASE}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        timeout: 35000,
    });
}

function downloadTelegramFileBuffer(filePath) {
    const fileUrl = `${TELEGRAM_FILE_BASE}/${filePath}`;
    return new Promise((resolve, reject) => {
        https.get(fileUrl, { timeout: 20000 }, res => {
            if (res.statusCode < 200 || res.statusCode >= 300) {
                return reject(new Error(`HTTP ${res.statusCode} khi tải file từ Telegram`));
            }
            const chunks = [];
            res.on("data", c => chunks.push(c));
            res.on("end", () => resolve(Buffer.concat(chunks)));
        }).on("error", reject);
    });
}

function sendTelegramDocumentBuffer(chatId, fileName, fileBuffer, caption = "") {
    const boundary = "----LC79AlgoZipBoundary" + crypto.randomBytes(12).toString("hex");
    const parts = [];

    parts.push(
        Buffer.from(
            `--${boundary}\r\n` +
            `Content-Disposition: form-data; name="chat_id"\r\n\r\n` +
            `${chatId}\r\n`,
            "utf8"
        )
    );

    if (caption) {
        parts.push(
            Buffer.from(
                `--${boundary}\r\n` +
                `Content-Disposition: form-data; name="caption"\r\n\r\n` +
                `${caption}\r\n`,
                "utf8"
            )
        );
    }

    parts.push(
        Buffer.from(
            `--${boundary}\r\n` +
            `Content-Disposition: form-data; name="document"; filename="${fileName}"\r\n` +
            `Content-Type: application/zip\r\n\r\n`,
            "utf8"
        )
    );
    parts.push(fileBuffer);
    parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, "utf8"));

    const bodyBuffer = Buffer.concat(parts);
    const parsedUrl = new URL(`${TELEGRAM_API_BASE}/sendDocument`);

    return new Promise((resolve, reject) => {
        const req = https.request(
            {
                hostname: parsedUrl.hostname,
                port: 443,
                path: parsedUrl.pathname,
                method: "POST",
                headers: {
                    "Content-Type": `multipart/form-data; boundary=${boundary}`,
                    "Content-Length": bodyBuffer.length,
                },
                timeout: 45000,
            },
            res => {
                let raw = "";
                res.setEncoding("utf8");
                res.on("data", d => { raw += d; });
                res.on("end", () => {
                    try {
                        const parsed = JSON.parse(raw);
                        if (!parsed.ok) {
                            return reject(new Error(parsed.description || "Telegram sendDocument thất bại"));
                        }
                        resolve(parsed);
                    } catch (e) {
                        reject(e);
                    }
                });
            }
        );
        req.on("error", reject);
        req.on("timeout", () => req.destroy(new Error("Timeout gửi file ZIP lên Telegram")));
        req.write(bodyBuffer);
        req.end();
    });
}

function isAuthorizedTelegramUser(userId) {
    if (TELEGRAM_ADMIN_IDS.length === 0) return true;
    return TELEGRAM_ADMIN_IDS.includes(String(userId));
}

async function handleTelegramMessage(msg) {
    if (!msg || !msg.chat) return;
    const chatId = msg.chat.id;
    const userId = msg.from ? msg.from.id : chatId;
    const userTag = msg.from
        ? (msg.from.username ? `@${msg.from.username}` : `${msg.from.first_name || "User"} (${userId})`)
        : String(chatId);

    if (!isAuthorizedTelegramUser(userId)) {
        await telegramApiCall("sendMessage", {
            chat_id: chatId,
            text: `⛔ Bạn không có quyền thay đổi thuật toán (ID: ${userId}).`,
        });
        return;
    }

    const text = (msg.text || "").trim();

    if (text === "/start" || text === "/help") {
        await telegramApiCall("sendMessage", {
            chat_id: chatId,
            text:
                "🤖 BOT QUẢN LÝ & CẬP NHẬT THUẬT TOÁN LC79 (TX & MD5)\n\n" +
                "📌 Cách thay thuật toán:\n" +
                "1. Gửi trực tiếp file `index.js` (chứa thuật toán mới, giữ nguyên cơ chế cũ) HOẶC file thuật toán `.js` lên đoạn chat này.\n" +
                "2. Bot sẽ tự động kiểm tra cú pháp, chạy test 40 phiên thực tế.\n" +
                "3. Nếu hợp lệ: Bot cập nhật nóng thuật toán vào API (`/api/tx`, `/api/md5`, `/api/all`) ngay lập tức và gửi lại tệp `.zip` hoàn thiện.\n\n" +
                "🛠 Các lệnh hỗ trợ:\n" +
                "• /status — Xem trạng thái thuật toán & kết quả dự đoán hiện tại\n" +
                "• /getzip — Tải lại tệp `.zip` hoàn thiện đang chạy\n" +
                "• /rollback — Khôi phục lại thuật toán trước đó",
        });
        return;
    }

    if (text === "/status") {
        const txPred = analyzers.tx.prediction;
        const md5Pred = analyzers.md5.prediction;
        await telegramApiCall("sendMessage", {
            chat_id: chatId,
            text:
                "📊 TRẠNG THÁI THUẬT TOÁN ĐANG CHẠY\n" +
                `• Nguồn: ${activeAlgorithmRuntime.sourceName}\n` +
                `• Loại lõi: ${activeAlgorithmRuntime.engineTypeDesc || "SuperHybridAIEngine"}\n` +
                `• Cập nhật lúc: ${activeAlgorithmRuntime.updatedAt}\n` +
                `• Cập nhật bởi: ${activeAlgorithmRuntime.updatedBy}\n\n` +
                `🎲 MD5 (#${analyzers.md5.nextSession || "?"}): ${md5Pred ? `${md5Pred.rawPrediction === "T" ? "TÀI" : "XỈU"} (${md5Pred.confidence}%)` : "Đang khởi tạo"}\n` +
                `🎲 TX (#${analyzers.tx.nextSession || "?"}): ${txPred ? `${txPred.rawPrediction === "T" ? "TÀI" : "XỈU"} (${txPred.confidence}%)` : "Đang khởi tạo"}`,
        });
        return;
    }

    if (text === "/getzip") {
        const currentAlgo = fs.existsSync(ACTIVE_ALGO_FILE)
            ? fs.readFileSync(ACTIVE_ALGO_FILE, "utf8")
            : DEFAULT_ALGORITHM_SOURCE;
        const pkg = buildCompletePackageZip(currentAlgo);
        await sendTelegramDocumentBuffer(
            chatId,
            pkg.zipFileName,
            pkg.zipBuffer,
            `📦 Tệp ZIP hoàn thiện đang chạy (${activeAlgorithmRuntime.sourceName})`
        );
        return;
    }

    if (text === "/rollback") {
        const res = rollbackAlgorithmAndBuildZip(userTag);
        if (!res.ok) {
            await telegramApiCall("sendMessage", {
                chat_id: chatId,
                text: `❌ Khôi phục thất bại: ${res.error}`,
            });
            return;
        }
        await pollAllChannels();
        await sendTelegramDocumentBuffer(
            chatId,
            res.zipFileName,
            res.zipBuffer,
            `↩️ Đã khôi phục thuật toán thành công!\n• Nguồn: ${res.sourceName}\n• Test mẫu: ${res.sampleTest.prediction} (${res.sampleTest.confidence}%)`
        );
        return;
    }

    // Xử lý khi người dùng upload file thuật toán lên Bot Telegram
    if (msg.document) {
        const doc = msg.document;
        const fileName = doc.file_name || "algorithm.js";
        const lowerName = fileName.toLowerCase();

        if (!lowerName.endsWith(".js") && !lowerName.endsWith(".txt")) {
            await telegramApiCall("sendMessage", {
                chat_id: chatId,
                text: `⚠️ Định dạng file không hợp lệ (${fileName}). Vui lòng upload file \`index.js\` hoặc file thuật toán \`.js\`.`,
            });
            return;
        }

        if (doc.file_size && doc.file_size > 2 * 1024 * 1024) {
            await telegramApiCall("sendMessage", {
                chat_id: chatId,
                text: "⚠️ File vượt quá giới hạn 2MB.",
            });
            return;
        }

        await telegramApiCall("sendMessage", {
            chat_id: chatId,
            text: `⏳ Đang tải và kiểm tra hợp lệ tệp "${fileName}"...`,
        });

        try {
            const fileInfoRes = await telegramApiCall("getFile", { file_id: doc.file_id });
            if (!fileInfoRes.ok || !fileInfoRes.result || !fileInfoRes.result.file_path) {
                throw new Error("Không lấy được đường dẫn file từ Telegram.");
            }

            const fileBuffer = await downloadTelegramFileBuffer(fileInfoRes.result.file_path);
            const rawCode = fileBuffer.toString("utf8");

            const applyRes = applyNewAlgorithmAndBuildZip(rawCode, fileName, userTag);
            if (!applyRes.ok) {
                await telegramApiCall("sendMessage", {
                    chat_id: chatId,
                    text:
                        `❌ TỆP KHÔNG HỢP LỆ — ĐÃ TỪ CHỐI THAY ĐỔI THUẬT TOÁN\n\n` +
                        `• File: ${fileName}\n` +
                        `• Lý do lỗi: ${applyRes.error}\n\n` +
                        `ℹ️ Hệ thống vẫn giữ nguyên thuật toán cũ đang chạy bình thường.`,
                });
                return;
            }

            // Ép chạy phân tích lại ngay lập tức trên dữ liệu thật của MD5 & TX
            await pollAllChannels();

            const md5Now = analyzers.md5.prediction;
            const txNow = analyzers.tx.prediction;

            const caption =
                `✅ CẬP NHẬT THUẬT TOÁN THÀNH CÔNG!\n` +
                `• File nhận: ${fileName}\n` +
                `• Chế độ nhận diện: ${applyRes.detectedFormat === "full_index_js" ? "index.js (Thay thuật toán, giữ nguyên cơ chế cũ)" : "File thuật toán độc lập"}\n` +
                `• Lõi thực thi: ${applyRes.engineTypeDesc}\n` +
                `• Kết quả test 40 phiên: ${applyRes.sampleTest.prediction} (${applyRes.sampleTest.confidence}%)\n` +
                `• MD5 hiện tại (#${analyzers.md5.nextSession || "?"}): ${md5Now ? `${md5Now.rawPrediction === "T" ? "TÀI" : "XỈU"} (${md5Now.confidence}%)` : "Đang cập nhật"}\n` +
                `• TX hiện tại (#${analyzers.tx.nextSession || "?"}): ${txNow ? `${txNow.rawPrediction === "T" ? "TÀI" : "XỈU"} (${txNow.confidence}%)` : "Đang cập nhật"}\n` +
                `📦 Đính kèm bên dưới là tệp ZIP hoàn thiện đã tích hợp thuật toán mới.`;

            await sendTelegramDocumentBuffer(
                chatId,
                applyRes.zipFileName,
                applyRes.zipBuffer,
                caption
            );
        } catch (err) {
            await telegramApiCall("sendMessage", {
                chat_id: chatId,
                text: `❌ Lỗi khi xử lý file "${fileName}": ${err.message}`,
            });
        }
    }
}

let telegramPollingActive = false;
async function startTelegramBotPolling() {
    if (telegramPollingActive || !TELEGRAM_BOT_TOKEN) return;
    telegramPollingActive = true;
    let offset = 0;

    try {
        // Xóa webhook nếu trước đó từng gắn webhook để polling hoạt động 100%
        await telegramApiCall("deleteWebhook", { drop_pending_updates: false });
        const me = await telegramApiCall("getMe");
        if (me && me.ok && me.result) {
            console.log(`[TELEGRAM-BOT] Đã kết nối Bot thành công: @${me.result.username} (ID: ${me.result.id})`);
        }
    } catch (err) {
        console.error("[TELEGRAM-BOT] Cảnh báo khởi tạo ban đầu:", err.message);
    }

    (async function pollLoop() {
        while (telegramPollingActive) {
            try {
                const res = await telegramApiCall("getUpdates", {
                    offset,
                    timeout: 25,
                    allowed_updates: ["message"],
                });
                if (res && res.ok && Array.isArray(res.result)) {
                    for (const upd of res.result) {
                        offset = upd.update_id + 1;
                        if (upd.message) {
                            await handleTelegramMessage(upd.message);
                        }
                    }
                }
            } catch (err) {
                console.error("[TELEGRAM-BOT] Lỗi polling (tự kết nối lại sau 3s):", err.message);
                await new Promise(r => setTimeout(r, 3000));
            }
        }
    })();
}


// ============================================================================
// BỘ ĐIỀU PHỐI PHÂN TÍCH REALTIME & THỐNG KÊ THẮNG / THUA / CHUỖI MAX
// ============================================================================
function normalizeApiPayload(data) {
    return Array.isArray(data)
        ? { list: data }
        : (data && Array.isArray(data.list)
            ? data
            : (data && data.data && Array.isArray(data.data.list) ? data.data : data));
}

class ChannelAnalyzer {
    constructor(channelKey, gameLabel, endpoints) {
        this.channelKey = channelKey;
        this.gameLabel = gameLabel;
        this.endpoints = endpoints;
        this.engine = createActiveEngineInstance();

        this.txHistory = [];
        this.rawList = [];
        this.currentSessionId = null;
        this.lastPredictedSession = null;
        this.lastPredictedSide = null;
        this.lastPredictedConf = null;
        this.lastPredictedBridge = null;
        this.prediction = null;
        this.nextSession = null;

        this.totalAnalyzed = 0;
        this.wins = 0;
        this.losses = 0;
        this.curWinStreak = 0;
        this.curLossStreak = 0;
        this.maxWinStreak = 0;
        this.maxLossStreak = 0;

        this.historyLog = [];
        this.isFetching = false;
        this.lastUpdatedAt = null;
        this.lastError = null;
        this.activeEndpoint = null;
    }

    async fetchAndAnalyze() {
        if (this.isFetching) return false;
        this.isFetching = true;
        try {
            let parsed = null;
            let rawItems = null;
            let usedEndpoint = null;

            for (const url of this.endpoints) {
                try {
                    const data = await httpRequestJson(url, { headers: DEFAULT_HEADERS, timeout: 10000 });
                    const normalized = normalizeApiPayload(data);
                    const rows = parseLines(normalized);
                    if (rows.length > 0) {
                        parsed = rows;
                        rawItems = Array.isArray(normalized.list) ? normalized.list : [];
                        usedEndpoint = url;
                        break;
                    }
                } catch (e) {
                    // Thử nguồn dự phòng tiếp theo
                }
            }

            if (!parsed || parsed.length === 0) {
                this.lastError = "Không thể kết nối tới API nguồn";
                return false;
            }

            this.lastError = null;
            this.activeEndpoint = usedEndpoint;
            this.lastUpdatedAt = new Date().toISOString();

            const prevSessionId = this.currentSessionId;
            this.txHistory = parsed;
            this.currentSessionId = parsed[parsed.length - 1].session;

            this.rawList = [...parsed]
                .sort((a, b) => b.session - a.session)
                .slice(0, 20)
                .map(item => {
                    const orig = rawItems.find(r => Number(r.id) === item.session);
                    return {
                        id: item.session,
                        ...(orig && orig._id ? { _id: orig._id } : {}),
                        resultTruyenThong: item.tx === "T" ? "TAI" : "XIU",
                        dices: item.dice,
                        point: item.total,
                    };
                });

            if (this.currentSessionId !== prevSessionId) {
                if (this.lastPredictedSession !== null && this.lastPredictedSide !== null) {
                    const matched = this.txHistory.find(item => item.session === this.lastPredictedSession);
                    if (matched) {
                        const won = matched.tx === this.lastPredictedSide;
                        this.engine.updateActual(matched.tx, this.lastPredictedSide);
                        this.totalAnalyzed++;
                        if (won) {
                            this.wins++;
                            this.curWinStreak++;
                            this.curLossStreak = 0;
                            if (this.curWinStreak > this.maxWinStreak) this.maxWinStreak = this.curWinStreak;
                        } else {
                            this.losses++;
                            this.curLossStreak++;
                            this.curWinStreak = 0;
                            if (this.curLossStreak > this.maxLossStreak) this.maxLossStreak = this.curLossStreak;
                        }
                        this.historyLog.unshift({
                            phien: matched.session,
                            du_doan: this.lastPredictedSide === "T" ? "TÀI" : "XỈU",
                            rawPrediction: this.lastPredictedSide,
                            do_tin_cay: this.lastPredictedConf,
                            cau: this.lastPredictedBridge || "Đang dò cầu",
                            ket_qua: matched.tx === "T" ? "TÀI" : "XỈU",
                            rawResult: matched.tx,
                            xuc_xac: matched.dice,
                            tong_diem: matched.total,
                            trang_thai: won ? "THẮNG" : "THUA",
                            won,
                            thoi_gian: new Date().toISOString(),
                        });
                        if (this.historyLog.length > 50) this.historyLog.pop();
                    } else {
                        const latest = this.txHistory[this.txHistory.length - 1];
                        this.engine.updateActual(latest.tx, null);
                    }
                }

                const nextSession = this.currentSessionId + 1;
                const prediction = this.engine.predict(this.txHistory);
                this.prediction = prediction;
                this.nextSession = nextSession;
                this.lastPredictedSession = nextSession;
                this.lastPredictedSide = prediction.rawPrediction;
                this.lastPredictedConf = prediction.confidence;
                this.lastPredictedBridge = prediction.bridge_name;
            }

            return true;
        } finally {
            this.isFetching = false;
        }
    }

    toApiResponse() {
        const p = this.prediction;
        const latest = this.txHistory.length ? this.txHistory[this.txHistory.length - 1] : null;
        const winRateNum = this.totalAnalyzed > 0
            ? Number(((this.wins / this.totalAnalyzed) * 100).toFixed(1))
            : 0;
        const winLossSummary = `${this.wins} Thắng / ${this.losses} Thua`;
        const maxStreakSummary = `Thắng max: ${this.maxWinStreak} | Thua max: ${this.maxLossStreak}`;

        return {
            status: p ? "ok" : "initializing",
            game: this.gameLabel,
            mode: this.channelKey,
            updated_at: this.lastUpdatedAt,

            // Thông tin phiên hiện tại đang dự đoán & phiên vừa chốt
            phien_hien_tai_dang_du_doan: this.nextSession,
            phien_du_doan: this.nextSession,
            phien_vua_chot: this.currentSessionId,
            phien_hien_tai: this.currentSessionId,

            // Kết quả phân tích dự đoán cho phiên hiện tại đang chạy
            du_doan: p ? (p.rawPrediction === "T" ? "TÀI" : "XỈU") : null,
            prediction: p ? p.prediction : null,
            rawPrediction: p ? p.rawPrediction : null,
            do_tin_cay: p ? p.confidence : null,
            confidence: p ? p.confidence : null,
            ty_le_tai: p ? p.tai_pct : null,
            ty_le_xiu: p ? p.xiu_pct : null,
            cau: p ? p.bridge_name : null,
            cau_xau: p ? p.is_too_bad : null,
            khuyen_nghi: p ? p.advice_status : null,
            thuat_toan: p ? p.algos : [],

            // Tổng Thắng / Thua & Chuỗi Thắng / Thua cao nhất (đầy đủ cả dạng số & chuỗi gộp cho tool ngoài)
            tong_phan_tich: this.totalAnalyzed,
            tong_thang: this.wins,
            tong_thua: this.losses,
            tong_thang_thua: winLossSummary,
            ty_le_thang: `${winRateNum.toFixed(1)}%`,
            chuoi_thang_cao_nhat: this.maxWinStreak,
            chuoi_thua_cao_nhat: this.maxLossStreak,
            chuoi_thang_thua_cao_nhat: maxStreakSummary,
            chuoi_thang_hien_tai: this.curWinStreak,
            chuoi_thua_hien_tai: this.curLossStreak,

            thong_ke: {
                phien_hien_tai_dang_du_doan: this.nextSession,
                tong_phan_tich: this.totalAnalyzed,
                tong_thang: this.wins,
                tong_thua: this.losses,
                tong_thang_thua: winLossSummary,
                ty_le_thang: `${winRateNum.toFixed(1)}%`,
                chuoi_thang_cao_nhat: this.maxWinStreak,
                chuoi_thua_cao_nhat: this.maxLossStreak,
                chuoi_thang_thua_cao_nhat: maxStreakSummary,
                chuoi_thang_hien_tai: this.curWinStreak,
                chuoi_thua_hien_tai: this.curLossStreak,
            },

            ket_qua_vua_ve: latest
                ? {
                    phien: latest.session,
                    xuc_xac: latest.dice,
                    tong_diem: latest.total,
                    ket_qua: latest.tx === "T" ? "TÀI" : "XỈU",
                    tx: latest.tx,
                }
                : null,

            // Lịch sử phân tích & đối soát từng phiên
            lich_su_doi_soat: this.historyLog.slice(0, 25),
            list: this.rawList,
            ...(this.lastError ? { error: this.lastError } : {}),
        };
    }
}

const analyzers = {
    tx: new ChannelAnalyzer("tx", "LC79 • TXHU", TX_TOOL_ENDPOINTS),
    md5: new ChannelAnalyzer("md5", "LC79 • TXMD5", MD5_TOOL_ENDPOINTS),
};

async function pollAllChannels() {
    await Promise.allSettled([
        analyzers.tx.fetchAndAnalyze(),
        analyzers.md5.fetchAndAnalyze(),
    ]);
}

function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload, null, 2);
    res.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Cache-Control": "no-store, no-cache, must-revalidate",
    });
    res.end(body);
}

function renderDashboardHtml(initialMode = "md5") {
    const safeMode = initialMode === "tx" ? "tx" : "md5";
    return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>LC79 Super Hybrid AI v3.0 — Phân Tích Từng Phiên & API (MD5 / TX)</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: #121317;
    color: #e2e8f0;
    min-height: 100vh;
    padding: 14px;
    display: flex;
    justify-content: center;
  }
  .container {
    width: 100%;
    max-width: 820px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .card {
    background: rgba(28, 30, 36, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.09);
    border-radius: 12px;
    padding: 14px 16px;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .title { font-size: 15px; font-weight: 800; color: #f8fafc; letter-spacing: 0.3px; }
  .sub-title { font-size: 11.5px; color: #94a3b8; margin-top: 2px; }
  .badge {
    font-size: 11px;
    font-weight: 800;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(34, 197, 94, 0.16);
    color: #4ade80;
    border: 1px solid rgba(34, 197, 94, 0.35);
  }
  .mode-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .mode-btn {
    padding: 12px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(20, 22, 27, 0.92);
    color: #94a3b8;
    font-size: 14px;
    font-weight: 800;
    cursor: pointer;
    transition: all 0.15s ease;
  }
  .mode-btn.active {
    background: #252934;
    color: #ffffff;
    border-color: #38bdf8;
    box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.35);
  }
  .sec-label {
    font-size: 11px;
    font-weight: 800;
    color: #94a3b8;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    margin-bottom: 8px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .api-row {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .api-input {
    flex: 1;
    min-width: 210px;
    background: #0e1014;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 8px;
    padding: 9px 11px;
    color: #38bdf8;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12.5px;
    outline: none;
  }
  .btn {
    padding: 9px 13px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.15);
    background: #2d313d;
    color: #f8fafc;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
    text-decoration: none;
    white-space: nowrap;
  }
  .btn:hover { background: #383d4c; }
  .btn-primary {
    background: #2563eb;
    border-color: #3b82f6;
    color: #fff;
  }
  .btn-primary:hover { background: #1d4ed8; }

  /* HERO: PHIÊN HIỆN TẠI ĐANG DỰ ĐOÁN */
  .hero-pred {
    background: linear-gradient(145deg, rgba(32, 36, 46, 0.95), rgba(22, 24, 30, 0.96));
    border: 1px solid rgba(56, 189, 248, 0.28);
  }
  .pred-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    padding-bottom: 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .pred-tag {
    display: inline-block;
    font-size: 11px;
    font-weight: 800;
    color: #38bdf8;
    background: rgba(56, 189, 248, 0.14);
    border: 1px solid rgba(56, 189, 248, 0.32);
    padding: 2px 8px;
    border-radius: 6px;
    margin-bottom: 5px;
  }
  .session-num {
    font-size: 24px;
    font-weight: 900;
    color: #ffffff;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  .prev-session-sub {
    font-size: 12px;
    color: #94a3b8;
    margin-top: 3px;
  }
  .pred-right {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
  }
  .pred-pill {
    padding: 8px 22px;
    border-radius: 10px;
    font-size: 20px;
    font-weight: 900;
    letter-spacing: 0.6px;
  }
  .pred-tai { background: rgba(239, 68, 68, 0.22); color: #f87171; border: 1px solid rgba(248, 113, 113, 0.5); }
  .pred-xiu { background: rgba(34, 197, 94, 0.22); color: #4ade80; border: 1px solid rgba(74, 222, 128, 0.5); }
  .pred-wait { background: rgba(148, 163, 184, 0.15); color: #cbd5e1; }
  .conf-chip {
    font-size: 12px;
    font-weight: 800;
    color: #fbbf24;
  }

  .prob-bar-wrap {
    margin-top: 12px;
  }
  .prob-labels {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    font-weight: 800;
    margin-bottom: 5px;
  }
  .prob-track {
    height: 8px;
    border-radius: 999px;
    background: #22c55e;
    overflow: hidden;
    display: flex;
  }
  .prob-fill-tai {
    height: 100%;
    background: #ef4444;
    transition: width 0.25s ease;
  }

  .meta-list {
    margin-top: 12px;
    display: flex;
    flex-direction: column;
    gap: 7px;
    font-size: 13px;
  }
  .meta-item { display: flex; justify-content: space-between; gap: 10px; }
  .meta-k { color: #94a3b8; white-space: nowrap; }
  .meta-v { color: #f1f5f9; font-weight: 700; text-align: right; }
  .algo-tags {
    margin-top: 10px;
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .algo-tag {
    font-size: 11px;
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.06);
    color: #cbd5e1;
    border: 1px solid rgba(255, 255, 255, 0.08);
  }

  /* THỐNG KÊ TỔNG THẮNG THUA & CHUỖI MAX */
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  @media (max-width: 600px) {
    .stats-grid { grid-template-columns: repeat(2, 1fr); }
  }
  .stat-box {
    background: #16181e;
    border: 1px solid rgba(255, 255, 255, 0.07);
    border-radius: 9px;
    padding: 10px;
    text-align: center;
  }
  .stat-title { font-size: 11px; color: #94a3b8; margin-bottom: 4px; }
  .stat-val { font-size: 18px; font-weight: 900; font-family: monospace; }
  .stat-sub { font-size: 10.5px; color: #64748b; margin-top: 2px; }
  .c-win { color: #4ade80; }
  .c-loss { color: #f87171; }
  .c-info { color: #38bdf8; }
  .c-warn { color: #fbbf24; }

  /* CẦU 20 PHIÊN GẦN NHẤT */
  .bead-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .bead {
    min-width: 54px;
    padding: 5px 6px;
    border-radius: 8px;
    background: #16181e;
    border: 1px solid rgba(255, 255, 255, 0.08);
    text-align: center;
    font-size: 11px;
  }
  .bead-id { font-size: 9.5px; color: #94a3b8; font-family: monospace; }
  .bead-res { font-weight: 900; font-size: 12px; margin-top: 1px; }
  .bead-t .bead-res { color: #f87171; }
  .bead-x .bead-res { color: #4ade80; }
  .bead-latest { border-color: #fbbf24; box-shadow: 0 0 0 1px rgba(251, 191, 36, 0.35); }

  /* BẢNG PHÂN TÍCH TỪNG PHIÊN */
  .table-wrap {
    width: 100%;
    overflow-x: auto;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.08);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12.5px;
    text-align: left;
  }
  th {
    background: #171920;
    color: #94a3b8;
    font-size: 11px;
    font-weight: 800;
    text-transform: uppercase;
    padding: 9px 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    white-space: nowrap;
  }
  td {
    padding: 9px 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    vertical-align: middle;
  }
  tr:last-child td { border-bottom: none; }
  tr.row-active {
    background: rgba(56, 189, 248, 0.09);
  }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-weight: 700; }
  .tag-t {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 5px;
    font-weight: 800;
    font-size: 11.5px;
    background: rgba(239, 68, 68, 0.2);
    color: #f87171;
  }
  .tag-x {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 5px;
    font-weight: 800;
    font-size: 11.5px;
    background: rgba(34, 197, 94, 0.2);
    color: #4ade80;
  }
  .st-win {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 5px;
    font-weight: 800;
    font-size: 11px;
    background: rgba(34, 197, 94, 0.22);
    color: #4ade80;
    border: 1px solid rgba(74, 222, 128, 0.35);
  }
  .st-loss {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 5px;
    font-weight: 800;
    font-size: 11px;
    background: rgba(239, 68, 68, 0.22);
    color: #f87171;
    border: 1px solid rgba(248, 113, 113, 0.35);
  }
  .st-wait {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 5px;
    font-weight: 800;
    font-size: 11px;
    background: rgba(56, 189, 248, 0.18);
    color: #38bdf8;
    border: 1px solid rgba(56, 189, 248, 0.35);
  }
  .bridge-sub {
    display: block;
    font-size: 11px;
    color: #94a3b8;
    margin-top: 2px;
  }

  pre {
    background: #0d0e12;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 8px;
    padding: 10px;
    font-size: 11.5px;
    color: #cbd5e1;
    overflow-x: auto;
    max-height: 260px;
  }
</style>
</head>
<body>
<div class="container">
  <div class="card header">
    <div>
      <div class="title">LC79 SUPER HYBRID AI v3.0 • PHÂN TÍCH TỪNG PHIÊN</div>
      <div class="sub-title">Chạy nền 24/24 • Đối soát thắng/thua & chuỗi max tự động</div>
    </div>
    <div class="badge" id="statusBadge">ĐANG KẾT NỐI...</div>
  </div>

  <div class="mode-tabs">
    <button type="button" class="mode-btn ${safeMode === "md5" ? "active" : ""}" id="btnModeMd5" onclick="setMode('md5')">CHẾ ĐỘ MD5 (TXMD5)</button>
    <button type="button" class="mode-btn ${safeMode === "tx" ? "active" : ""}" id="btnModeTx" onclick="setMode('tx')">CHẾ ĐỘ TX (TXHU)</button>
  </div>

  <div class="card">
    <div class="sec-label">
      <span id="apiLabel">ĐƯỜNG LINK API GẮN VÀO TOOL NGOÀI (${safeMode.toUpperCase()})</span>
      <span style="color:#38bdf8;">Có sẵn: Phiên đang dự đoán • Tổng Thắng/Thua • Chuỗi Max</span>
    </div>
    <div class="api-row">
      <input type="text" class="api-input" id="apiUrlInput" readonly value="" />
      <button type="button" class="btn btn-primary" id="btnCopy" onclick="copyApiUrl()">Sao chép API</button>
      <a class="btn" id="btnOpenRaw" href="/api/${safeMode}" target="_blank">Mở JSON gốc</a>
    </div>
  </div>

  <!-- PHIÊN HIỆN TẠI ĐANG DỰ ĐOÁN -->
  <div class="card hero-pred">
    <div class="pred-top">
      <div>
        <div class="pred-tag" id="gameName">PHIÊN HIỆN TẠI ĐANG DỰ ĐOÁN • ${safeMode === "md5" ? "TXMD5" : "TXHU"}</div>
        <div class="session-num" id="nextSession">Phiên #---</div>
        <div class="prev-session-sub" id="lastResultVal">Phiên vừa chốt: đang tải...</div>
      </div>
      <div class="pred-right">
        <div class="pred-pill pred-wait" id="predSide">--</div>
        <div class="conf-chip" id="confVal">Độ tin cậy: --%</div>
      </div>
    </div>

    <div class="prob-bar-wrap">
      <div class="prob-labels">
        <span class="c-loss" id="taiPctLabel">TÀI: --%</span>
        <span class="c-win" id="xiuPctLabel">XỈU: --%</span>
      </div>
      <div class="prob-track">
        <div class="prob-fill-tai" id="taiBarFill" style="width: 50%;"></div>
      </div>
    </div>

    <div class="meta-list">
      <div class="meta-item"><span class="meta-k">Cấu trúc cầu hiện tại:</span><span class="meta-v" id="bridgeVal">Đang dò cầu...</span></div>
      <div class="meta-item"><span class="meta-k">Khuyến nghị AI:</span><span class="meta-v" id="adviceVal">--</span></div>
    </div>
    <div class="algo-tags" id="algoTags"></div>
  </div>

  <!-- THỐNG KÊ TỔNG THẮNG THUA & CHUỖI THẮNG THUA CAO NHẤT -->
  <div class="card">
    <div class="sec-label">
      <span>THỐNG KÊ ĐỐI SOÁT REALTIME</span>
      <span class="c-warn" id="winRateBadge">Tỷ lệ thắng: 0.0%</span>
    </div>
    <div class="stats-grid">
      <div class="stat-box">
        <div class="stat-title">Tổng Thắng</div>
        <div class="stat-val c-win" id="statWins">0</div>
        <div class="stat-sub" id="statCurWin">Đang thắng: 0</div>
      </div>
      <div class="stat-box">
        <div class="stat-title">Tổng Thua</div>
        <div class="stat-val c-loss" id="statLosses">0</div>
        <div class="stat-sub" id="statCurLoss">Đang thua: 0</div>
      </div>
      <div class="stat-box">
        <div class="stat-title">Chuỗi Thắng Cao Nhất</div>
        <div class="stat-val c-info" id="statMaxWin">0</div>
        <div class="stat-sub">Kỷ lục Win</div>
      </div>
      <div class="stat-box">
        <div class="stat-title">Chuỗi Thua Cao Nhất</div>
        <div class="stat-val c-loss" id="statMaxLoss">0</div>
        <div class="stat-sub">Kỷ lục Loss</div>
      </div>
    </div>
  </div>

  <!-- BẢNG PHÂN TÍCH & ĐỐI SOÁT TRÊN TỪNG PHIÊN -->
  <div class="card">
    <div class="sec-label">
      <span>PHÂN TÍCH & ĐỐI SOÁT CHI TIẾT TRÊN TỪNG PHIÊN</span>
      <span id="analyzedCountLbl">Đã đối soát: 0 phiên</span>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Phiên</th>
            <th>AI Dự Đoán & Cầu</th>
            <th>Kết Quả Về</th>
            <th>Trạng Thái</th>
          </tr>
        </thead>
        <tbody id="sessionTableBody">
          <tr><td colspan="4" style="text-align:center;color:#94a3b8;">Đang tải dữ liệu từng phiên...</td></tr>
        </tbody>
      </table>
    </div>
  </div>

  <!-- LỊCH SỬ 20 PHIÊN GẦN NHẤT -->
  <div class="card">
    <div class="sec-label">
      <span>20 PHIÊN KẾT QUẢ GẦN NHẤT</span>
      <span>Mới nhất bên trái</span>
    </div>
    <div class="bead-strip" id="beadStrip"></div>
  </div>

  <!-- XEM TRƯỚC JSON API BÁO RA NGOÀI -->
  <div class="card">
    <div class="sec-label">
      <span>DỮ LIỆU JSON API BÁO RA TOOL NGOÀI</span>
      <span>Cập nhật mỗi 2 giây</span>
    </div>
    <pre id="jsonPreview">Đang tải dữ liệu...</pre>
  </div>
</div>

<script>
  let currentMode = "${safeMode}";

  function getApiFullUrl(mode) {
    return window.location.origin + "/api/" + mode;
  }

  function updateApiLinkUI() {
    const fullUrl = getApiFullUrl(currentMode);
    document.getElementById("apiUrlInput").value = fullUrl;
    document.getElementById("apiLabel").textContent =
      "ĐƯỜNG LINK API GẮN VÀO TOOL NGOÀI (" + currentMode.toUpperCase() + ")";
    document.getElementById("btnOpenRaw").href = "/api/" + currentMode;
    document.getElementById("btnModeMd5").classList.toggle("active", currentMode === "md5");
    document.getElementById("btnModeTx").classList.toggle("active", currentMode === "tx");
  }

  function setMode(mode) {
    currentMode = mode === "tx" ? "tx" : "md5";
    const url = new URL(window.location.href);
    url.searchParams.set("mode", currentMode);
    window.history.replaceState({}, "", url.toString());
    updateApiLinkUI();
    refreshData();
  }

  async function copyApiUrl() {
    const input = document.getElementById("apiUrlInput");
    const btn = document.getElementById("btnCopy");
    try {
      await navigator.clipboard.writeText(input.value);
    } catch (e) {
      input.select();
      document.execCommand("copy");
    }
    btn.textContent = "Đã sao chép!";
    setTimeout(() => { btn.textContent = "Sao chép API"; }, 1500);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderSessionTable(data) {
    const tbody = document.getElementById("sessionTableBody");
    const rows = [];

    // Dòng đầu tiên luôn là PHIÊN HIỆN TẠI ĐANG DỰ ĐOÁN
    if (data.phien_hien_tai_dang_du_doan) {
      const predClass = data.du_doan === "TÀI" ? "tag-t" : "tag-x";
      rows.push(
        '<tr class="row-active">' +
          '<td class="mono">#' + escapeHtml(data.phien_hien_tai_dang_du_doan) +
            '<span class="bridge-sub" style="color:#38bdf8;">Đang dự đoán</span></td>' +
          '<td><span class="' + predClass + '">' + escapeHtml(data.du_doan || "--") +
            ' (' + escapeHtml(data.do_tin_cay ?? "--") + '%)</span>' +
            '<span class="bridge-sub">' + escapeHtml(data.cau || "") + '</span></td>' +
          '<td style="color:#94a3b8;">Đang chờ mở bát...</td>' +
          '<td><span class="st-wait">ĐANG CHỜ</span></td>' +
        '</tr>'
      );
    }

    const logs = Array.isArray(data.lich_su_doi_soat) ? data.lich_su_doi_soat : [];
    for (const item of logs) {
      const pClass = item.du_doan === "TÀI" ? "tag-t" : "tag-x";
      const rClass = item.ket_qua === "TÀI" ? "tag-t" : "tag-x";
      const stClass = item.trang_thai === "THẮNG" ? "st-win" : "st-loss";
      const dices = Array.isArray(item.xuc_xac) && item.xuc_xac.length === 3
        ? ("[" + item.xuc_xac.join("-") + "] ")
        : "";
      rows.push(
        '<tr>' +
          '<td class="mono">#' + escapeHtml(item.phien) + '</td>' +
          '<td><span class="' + pClass + '">' + escapeHtml(item.du_doan) +
            (item.do_tin_cay ? (' (' + escapeHtml(item.do_tin_cay) + '%)') : '') + '</span>' +
            '<span class="bridge-sub">' + escapeHtml(item.cau || "") + '</span></td>' +
          '<td><span class="' + rClass + '">' + escapeHtml(item.ket_qua) + '</span> ' +
            '<span class="mono" style="font-size:11.5px;color:#cbd5e1;">' + escapeHtml(dices + item.tong_diem + "đ") + '</span></td>' +
          '<td><span class="' + stClass + '">' + escapeHtml(item.trang_thai) + '</span></td>' +
        '</tr>'
      );
    }

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8;">Chưa có dữ liệu phiên</td></tr>';
    } else {
      tbody.innerHTML = rows.join("");
    }
  }

  function renderBeadStrip(list) {
    const strip = document.getElementById("beadStrip");
    if (!Array.isArray(list) || !list.length) {
      strip.innerHTML = "";
      return;
    }
    strip.innerHTML = list.slice(0, 20).map((item, idx) => {
      const isTai = item.resultTruyenThong === "TAI" || Number(item.point) >= 11;
      const cls = isTai ? "bead bead-t" : "bead bead-x";
      const latestCls = idx === 0 ? " bead-latest" : "";
      const shortId = String(item.id).slice(-4);
      return '<div class="' + cls + latestCls + '" title="Phiên #' + escapeHtml(item.id) + ': ' + escapeHtml(item.point) + ' điểm">' +
        '<div class="bead-id">#' + escapeHtml(shortId) + '</div>' +
        '<div class="bead-res">' + (isTai ? 'T' : 'X') + ' • ' + escapeHtml(item.point) + '</div>' +
      '</div>';
    }).join("");
  }

  async function refreshData() {
    try {
      const res = await fetch("/api/" + currentMode, { cache: "no-store" });
      const data = await res.json();

      document.getElementById("statusBadge").textContent =
        data.status === "ok" ? "ONLINE • CHẠY 24/24" : "ĐANG KHỞI TẠO...";
      document.getElementById("gameName").textContent =
        "PHIÊN HIỆN TẠI ĐANG DỰ ĐOÁN • " + (data.game || ("LC79 • " + currentMode.toUpperCase()));
      document.getElementById("nextSession").textContent =
        data.phien_hien_tai_dang_du_doan ? ("Phiên #" + data.phien_hien_tai_dang_du_doan) : "Phiên #---";

      const predEl = document.getElementById("predSide");
      predEl.classList.remove("pred-tai", "pred-xiu", "pred-wait");
      if (data.du_doan === "TÀI") {
        predEl.textContent = "TÀI";
        predEl.classList.add("pred-tai");
      } else if (data.du_doan === "XỈU") {
        predEl.textContent = "XỈU";
        predEl.classList.add("pred-xiu");
      } else {
        predEl.textContent = "--";
        predEl.classList.add("pred-wait");
      }

      document.getElementById("confVal").textContent =
        "Độ tin cậy: " + (data.do_tin_cay !== null ? (data.do_tin_cay + "%") : "--%");

      const taiPct = Number(data.ty_le_tai ?? 50);
      const xiuPct = Number(data.ty_le_xiu ?? 50);
      document.getElementById("taiPctLabel").textContent = "TÀI: " + taiPct + "%";
      document.getElementById("xiuPctLabel").textContent = "XỈU: " + xiuPct + "%";
      document.getElementById("taiBarFill").style.width = Math.max(5, Math.min(95, taiPct)) + "%";

      document.getElementById("bridgeVal").textContent = data.cau || "--";
      document.getElementById("adviceVal").textContent = data.khuyen_nghi || "--";

      const algoBox = document.getElementById("algoTags");
      if (Array.isArray(data.thuat_toan)) {
        algoBox.innerHTML = data.thuat_toan.map(t => '<span class="algo-tag">' + escapeHtml(t) + '</span>').join("");
      }

      if (data.ket_qua_vua_ve) {
        const k = data.ket_qua_vua_ve;
        const dices = Array.isArray(k.xuc_xac) && k.xuc_xac.length ? ("[" + k.xuc_xac.join("-") + "] ") : "";
        document.getElementById("lastResultVal").textContent =
          "Phiên vừa chốt #" + k.phien + ": " + dices + k.tong_diem + " điểm (" + k.ket_qua + ")";
      }

      document.getElementById("statWins").textContent = data.tong_thang ?? 0;
      document.getElementById("statLosses").textContent = data.tong_thua ?? 0;
      document.getElementById("statCurWin").textContent = "Chuỗi thắng hiện tại: " + (data.chuoi_thang_hien_tai ?? 0);
      document.getElementById("statCurLoss").textContent = "Chuỗi thua hiện tại: " + (data.chuoi_thua_hien_tai ?? 0);
      document.getElementById("statMaxWin").textContent = data.chuoi_thang_cao_nhat ?? 0;
      document.getElementById("statMaxLoss").textContent = data.chuoi_thua_cao_nhat ?? 0;
      document.getElementById("winRateBadge").textContent =
        (data.tong_thang_thua || "0 Thắng / 0 Thua") + " (" + (data.ty_le_thang || "0.0%") + ")";
      document.getElementById("analyzedCountLbl").textContent =
        "Đã đối soát: " + (data.tong_phan_tich ?? 0) + " phiên";

      renderSessionTable(data);
      renderBeadStrip(data.list);

      const previewObj = {
        status: data.status,
        game: data.game,
        phien_hien_tai_dang_du_doan: data.phien_hien_tai_dang_du_doan,
        phien_vua_chot: data.phien_vua_chot,
        du_doan: data.du_doan,
        do_tin_cay: data.do_tin_cay,
        cau: data.cau,
        tong_thang: data.tong_thang,
        tong_thua: data.tong_thua,
        tong_thang_thua: data.tong_thang_thua,
        chuoi_thang_cao_nhat: data.chuoi_thang_cao_nhat,
        chuoi_thua_cao_nhat: data.chuoi_thua_cao_nhat,
        chuoi_thang_thua_cao_nhat: data.chuoi_thang_thua_cao_nhat,
        lich_su_doi_soat: Array.isArray(data.lich_su_doi_soat) ? data.lich_su_doi_soat.slice(0, 3) : [],
      };
      document.getElementById("jsonPreview").textContent = JSON.stringify(previewObj, null, 2);
    } catch (err) {
      document.getElementById("statusBadge").textContent = "LỖI KẾT NỐI";
    }
  }

  updateApiLinkUI();
  refreshData();
  setInterval(refreshData, 2000);
</script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
    if (req.method === "OPTIONS") {
        res.writeHead(204, {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
        });
        return res.end();
    }

    const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = parsedUrl.pathname.replace(/\/+$/, "") || "/";
    const formatParam = (parsedUrl.searchParams.get("format") || "").toLowerCase();
    const modeParam = (parsedUrl.searchParams.get("mode") || "md5").toLowerCase();

    if (pathname === "/health") {
        return sendJson(res, 200, {
            status: "ok",
            uptime_seconds: Math.floor(process.uptime()),
            tx_session: analyzers.tx.currentSessionId,
            tx_predicting_session: analyzers.tx.nextSession,
            md5_session: analyzers.md5.currentSessionId,
            md5_predicting_session: analyzers.md5.nextSession,
        });
    }

    if (pathname === "/api/tx" || pathname === "/tx" || pathname === "/v1/tx/sessions") {
        if (!analyzers.tx.prediction) await analyzers.tx.fetchAndAnalyze();
        return sendJson(res, 200, analyzers.tx.toApiResponse());
    }

    if (pathname === "/api/md5" || pathname === "/md5" || pathname === "/v1/txmd5/sessions") {
        if (!analyzers.md5.prediction) await analyzers.md5.fetchAndAnalyze();
        return sendJson(res, 200, analyzers.md5.toApiResponse());
    }

    if (pathname === "/api/all" || pathname === "/api" || (pathname === "/" && formatParam === "json")) {
        if (!analyzers.tx.prediction || !analyzers.md5.prediction) {
            await pollAllChannels();
        }
        return sendJson(res, 200, {
            status: "ok",
            service: "LC79 Super Hybrid AI Analyzer v3.2 (TX & MD5)",
            endpoints: {
                tx: "/api/tx",
                md5: "/api/md5",
                all: "/api/all",
                health: "/health",
            },
            tx: analyzers.tx.toApiResponse(),
            md5: analyzers.md5.toApiResponse(),
        });
    }

    if (pathname === "/") {
        if (!analyzers.tx.prediction || !analyzers.md5.prediction) {
            await pollAllChannels();
        }
        const html = renderDashboardHtml(modeParam);
        res.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store, no-cache, must-revalidate",
        });
        return res.end(html);
    }

    return sendJson(res, 404, {
        status: "error",
        message: "Endpoint không tồn tại. Sử dụng /, /api/tx, /api/md5 hoặc /api/all",
    });
});

async function startServer() {
    await pollAllChannels();
    setInterval(pollAllChannels, POLL_INTERVAL_MS);

    server.listen(PORT, "0.0.0.0", () => {
        console.log(`[LC79-AI-API] Server đang chạy tại cổng ${PORT}`);
        console.log(`[LC79-AI-API] Web UI      : http://0.0.0.0:${PORT}/`);
        console.log(`[LC79-AI-API] Endpoint TX : http://0.0.0.0:${PORT}/api/tx`);
        console.log(`[LC79-AI-API] Endpoint MD5: http://0.0.0.0:${PORT}/api/md5`);
    });
}

if (require.main === module) {
    startServer();
    startTelegramBotPolling();
}

module.exports = {
    get SuperHybridAIEngine() { return activeAlgorithmRuntime.exports?.SuperHybridAIEngine; },
    ChannelAnalyzer,
    analyzers,
    parseLines,
    get extractFeatures() { return activeAlgorithmRuntime.exports?.extractFeatures; },
    get detectPatternType() { return activeAlgorithmRuntime.exports?.detectPatternType; },
    get predictFromPattern() { return activeAlgorithmRuntime.exports?.predictFromPattern; },
    get predictTaiXiuClassic() { return activeAlgorithmRuntime.exports?.predictTaiXiuClassic; },
    applyNewAlgorithmAndBuildZip,
    compileAndValidateAlgorithm,
};
