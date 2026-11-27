// ============================================================================
// THUẬT TOÁN PHÂN TÍCH GIỮ NGUYÊN 100% TỪ v1-v3.js (KHÔNG CHỈNH SỬA DÒNG NÀO)
// ============================================================================
const MAX_STORE_ROUNDS = 200;
const WINDOW_20_ROUNDS = 20;

const DEFAULT_HEADERS = {
    "Content-Type": "application/json",
    "Cache-Control": "no-cache",
    "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
};

// ============================================================================
// PHẦN 1: CÁC HÀM GỐC TỪ apilc79auto.js (GIỮ NGUYÊN 100% ÉP BUỘC)
// ============================================================================
function extractFeatures(history) {
    const tx = history.map(h => h.tx === "T" ? "t" : "x");
    const totals = history.map(h => h.total);
    const freq = {};
    for (const v of tx) freq[v] = (freq[v] || 0) + 1;
    let runs = [], cur = tx[0], len = 1;
    for (let i = 1; i < tx.length; i++) {
        if (tx[i] === cur) len++;
        else { runs.push({ val: cur, len }); cur = tx[i]; len = 1; }
    }
    if (tx.length) runs.push({ val: cur, len });
    return { tx, totals, freq, runs, maxRun: runs.reduce((m, r) => Math.max(m, r.len), 0) };
}

function detectPatternType(runs) {
    if (runs.length < 3) return null;
    const lastRuns = runs.slice(-6);
    const lengths = lastRuns.map(r => r.len);
    const values = lastRuns.map(r => r.val);
    if (lastRuns.length >= 3) {
        if (lengths.every(l => l === 1) && values.every((v, i) => i === 0 || v !== values[i - 1])) return "1_1_pattern";
        if (lengths.every(l => l === 2) && values.every((v, i) => i === 0 || v !== values[i - 1])) return "2_2_pattern";
        if (lengths.every(l => l === 3) && values.every((v, i) => i === 0 || v !== values[i - 1])) return "3_3_pattern";
        if (lengths.length >= 5 && lengths[0] === 2 && lengths[1] === 1 && lengths[2] === 2 && lengths[3] === 1 && lengths[4] === 2) return "2_1_2_pattern";
        if (lengths.length >= 5 && lengths[0] === 1 && lengths[1] === 2 && lengths[2] === 1 && lengths[3] === 2 && lengths[4] === 1) return "1_2_1_pattern";
        if (lengths.length >= 5 && lengths[0] === 3 && lengths[1] === 2 && lengths[2] === 3 && lengths[3] === 2 && lengths[4] === 3) return "3_2_3_pattern";
        if (lengths.length >= 5 && lengths[0] === 4 && lengths[1] === 2 && lengths[2] === 4 && lengths[3] === 2 && lengths[4] === 4) return "4_2_4_pattern";
        if (lengths.length >= 5 && lengths[0] === 2 && lengths[1] === 2 && lengths[2] === 1 && lengths[3] === 2 && lengths[4] === 2) return "2_2_1_pattern";
        if (lengths.length >= 5 && lengths[0] === 1 && lengths[1] === 3 && lengths[2] === 1 && lengths[3] === 3 && lengths[4] === 1) return "1_3_1_pattern";
        if (lengths.length >= 5 && lengths[0] === 3 && lengths[1] === 1 && lengths[2] === 3 && lengths[3] === 1 && lengths[4] === 3) return "3_1_3_pattern";
    }
    const lastRun = lastRuns[lastRuns.length - 1];
    if (lastRun && lastRun.len >= 5) return "long_run_pattern";
    return null;
}

function predictFromPattern(patternType, runs, lastTx) {
    if (!patternType) return null;
    const lastRun = runs[runs.length - 1];
    switch (patternType) {
        case "1_1_pattern": return lastTx === "t" ? "x" : "t";
        case "2_2_pattern": return lastRun.len === 2 ? (lastRun.val === "t" ? "x" : "t") : lastRun.val;
        case "3_3_pattern": return lastRun.len === 3 ? (lastRun.val === "t" ? "x" : "t") : lastRun.val;
        case "2_1_2_pattern":
            if (lastRun.len === 2) return lastRun.val === "t" ? "x" : "t";
            if (lastRun.len === 1) return lastRun.val;
            return null;
        case "1_2_1_pattern":
            if (lastRun.len === 1) return lastRun.val === "t" ? "x" : "t";
            if (lastRun.len === 2) return lastRun.val;
            return null;
        case "3_2_3_pattern":
        case "4_2_4_pattern":
            if (lastRun.len >= 3) return lastRun.val === "t" ? "x" : "t";
            if (lastRun.len === 2) return lastRun.val;
            return null;
        case "2_2_1_pattern":
            if (lastRun.len === 2) return lastRun.val === "t" ? "x" : "t";
            if (lastRun.len === 1) return lastRun.val === "t" ? "x" : "t";
            return null;
        case "1_3_1_pattern":
            if (lastRun.len === 1) return lastRun.val === "t" ? "x" : "t";
            if (lastRun.len === 3) return lastRun.val;
            return null;
        case "3_1_3_pattern":
            if (lastRun.len === 3) return lastRun.val === "t" ? "x" : "t";
            if (lastRun.len === 1) return lastRun.val;
            return null;
        case "long_run_pattern":
            if (lastRun.len > 7) return lastRun.val === "t" ? "x" : "t";
            if (lastRun.len >= 4) return lastRun.val;
            return null;
        default: return null;
    }
}

function parseLines(data) {
    if (!data || !Array.isArray(data.list)) return [];
    const sortedList = [...data.list].sort((a, b) => (b.id || 0) - (a.id || 0));
    const arr = sortedList
        .map(item => {
            const dices = Array.isArray(item.dices)
                ? item.dices.map(Number)
                : Array.isArray(item.dice)
                    ? item.dice.map(Number)
                    : [];
            const point = dices.length === 3
                ? dices.reduce((s, v) => s + v, 0)
                : Number(item.point ?? item.sum ?? item.total ?? 0);
            if (!item.id || point < 3 || point > 18) return null;
            return {
                session: Number(item.id),
                dice: dices,
                total: point,
                result: item.resultTruyenThong || item.result || (point >= 11 ? "TAI" : "XIU"),
                tx: point >= 11 ? "T" : "X",
            };
        })
        .filter(Boolean);
    return arr.sort((a, b) => a.session - b.session);
}

function formatMoney(n) {
    const num = Math.round(Number(n) || 0);
    const sign = num < 0 ? "-" : "";
    return sign + Math.abs(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function parseMoneyInput(raw, fallback = 0) {
    if (raw === null || raw === undefined) return fallback;
    let s = String(raw).trim().toLowerCase().replace(/\s+/g, "").replace(/đ|xu|vnd/g, "");
    if (!s) return fallback;
    let mult = 1;
    if (s.endsWith("m") || s.endsWith("tr")) {
        mult = 1000000;
        s = s.replace(/(m|tr)$/, "");
    } else if (s.endsWith("k")) {
        mult = 1000;
        s = s.replace(/k$/, "");
    }
    s = s.replace(/\./g, "").replace(/,/g, ".");
    const val = parseFloat(s);
    if (Number.isNaN(val)) return fallback;
    return Math.round(val * mult);
}

const PATTERN_DB = {
    "tttt":    { t: 73, x: 27 }, "xxxx":    { t: 27, x: 73 },
    "tttttt":  { t: 83, x: 17 }, "xxxxxx":  { t: 17, x: 83 },
    "ttttx":   { t: 40, x: 60 }, "xxxxt":   { t: 60, x: 40 },
    "ttttttx": { t: 30, x: 70 }, "xxxxxxt": { t: 70, x: 30 },
    "ttxx":    { t: 62, x: 38 }, "xxtt":    { t: 38, x: 62 },
    "txx":     { t: 60, x: 40 }, "xtt":     { t: 40, x: 60 },
    "ttx":     { t: 65, x: 35 }, "xxt":     { t: 35, x: 65 },
    "txt":     { t: 58, x: 42 }, "xtx":     { t: 42, x: 58 },
    "tttx":    { t: 70, x: 30 }, "xxxt":    { t: 30, x: 70 },
    "ttxt":    { t: 63, x: 37 }, "xxtx":    { t: 37, x: 63 },
    "txxx":    { t: 25, x: 75 }, "xttt":    { t: 75, x: 25 },
    "ttxtx":   { t: 62, x: 38 }, "xxtxt":   { t: 38, x: 62 },
    "ttxxt":   { t: 55, x: 45 }, "xxttx":   { t: 45, x: 55 },
    "txtx":    { t: 52, x: 48 }, "xtxt":    { t: 48, x: 52 },
    "txtxt":   { t: 53, x: 47 }, "xtxtx":   { t: 47, x: 53 },
    "txtxtxt": { t: 57, x: 43 }, "xtxtxtx": { t: 43, x: 57 },
};

function detectStreak(vals) {
    if (!vals.length) return { streak: 0, current: null, breakProb: 0 };
    let streak = 1;
    const current = vals[vals.length - 1];
    for (let i = vals.length - 2; i >= 0; i--) {
        if (vals[i] === current) streak++;
        else break;
    }
    const last15 = vals.slice(-15);
    let switches = 0;
    for (let i = 1; i < last15.length; i++) {
        if (last15[i] !== last15[i - 1]) switches++;
    }
    const tCount = last15.filter(v => v === "t").length;
    const imbalance = Math.abs(tCount - (last15.length - tCount)) / last15.length;
    let breakProb = 0;
    if (streak >= 8) breakProb = Math.min(0.6 + (switches / 15) + imbalance * 0.15, 0.9);
    else if (streak >= 5) breakProb = Math.min(0.35 + (switches / 10) + imbalance * 0.25, 0.85);
    else if (streak >= 3 && switches >= 7) breakProb = 0.3;
    return { streak, current, breakProb };
}

function ngramPredict(vals) {
    const results = [];
    for (let len = 2; len <= 5; len++) {
        if (vals.length < len + 1) continue;
        const pattern = vals.slice(-len).join("");
        let tCount = 0, xCount = 0, total = 0;
        for (let i = 0; i <= vals.length - len - 1; i++) {
            const seg = vals.slice(i, i + len).join("");
            if (seg === pattern) {
                total++;
                if (vals[i + len] === "t") tCount++;
                else xCount++;
            }
        }
        if (total >= 2) {
            const prob = tCount / total;
            results.push({
                len,
                prediction: prob > 0.5 ? "t" : "x",
                confidence: Math.abs(prob - 0.5) * 200,
                samples: total,
                ratio: tCount + "/" + xCount,
            });
        }
    }
    results.sort((a, b) => (b.len * b.samples) - (a.len * a.samples));
    return results[0] || null;
}

function weightedTrend(vals) {
    const last15 = vals.slice(-15);
    if (last15.length < 3) return null;
    const weights = last15.map((_, i) => Math.pow(1.15, i));
    let tW = 0, xW = 0, totalW = 0;
    last15.forEach((v, i) => {
        totalW += weights[i];
        if (v === "t") tW += weights[i];
        else xW += weights[i];
    });
    const ratio = (tW - xW) / totalW;
    return {
        prediction: ratio > 0 ? "t" : "x",
        confidence: Math.abs(ratio) * 100,
    };
}

function meanDeviation(vals) {
    const last12 = vals.slice(-12);
    if (last12.length < 3) return null;
    const tCount = last12.filter(v => v === "t").length;
    const deviation = Math.abs(tCount - (last12.length - tCount)) / last12.length;
    if (deviation < 0.35) {
        return { prediction: last12[last12.length - 1] === "x" ? "t" : "x", confidence: 55 + deviation * 30 };
    }
    return { prediction: tCount > last12.length - tCount ? "t" : "x", confidence: 50 + deviation * 50 };
}

function detectCycle(vals) {
    if (vals.length < 20) return null;
    const values = vals.map(v => v === "t" ? 1 : -1);
    const n = values.length;
    let bestPeriod = 0, bestCorrelation = -1;
    for (let period = 2; period <= Math.floor(n / 3); period++) {
        let correlation = 0, count = 0;
        for (let i = 0; i < n - period; i++) {
            correlation += values[i] * values[i + period];
            count++;
        }
        correlation /= count;
        if (correlation > bestCorrelation) {
            bestCorrelation = correlation;
            bestPeriod = period;
        }
    }
    if (bestCorrelation < 0.2) return null;
    const position = vals.length % bestPeriod;
    const cycleResults = [];
    for (let j = position; j < vals.length; j += bestPeriod) {
        cycleResults.push(vals[j]);
    }
    const tCount2 = cycleResults.filter(r => r === "t").length;
    return {
        period: bestPeriod,
        correlation: bestCorrelation,
        prediction: tCount2 > cycleResults.length / 2 ? "t" : "x",
        confidence: Math.abs(tCount2 / cycleResults.length - 0.5) * 200,
    };
}

function markovPredict(vals) {
    const orders = [3, 2, 1];
    for (let oi = 0; oi < orders.length; oi++) {
        const order = orders[oi];
        if (vals.length <= order) continue;
        const table = {};
        for (let i = 0; i <= vals.length - order - 1; i++) {
            const key = vals.slice(i, i + order).join("\u2192");
            const next = vals[i + order];
            if (!table[key]) table[key] = { t: 0, x: 0 };
            table[key][next]++;
        }
        const state = vals.slice(-order).join("\u2192");
        const cnt = table[state];
        if (!cnt) continue;
        const total = cnt.t + cnt.x;
        if (total < 3) continue;
        return {
            prediction: cnt.t >= cnt.x ? "t" : "x",
            confidence: Math.round((Math.max(cnt.t, cnt.x) / total) * 100),
            order,
            samples: total,
        };
    }
    return null;
}

function fibonacciMomentum(vals) {
    if (vals.length < 10) return null;
    const fib = [1, 1, 2, 3, 5, 8, 13, 21];
    let tScore = 0, xScore = 0;
    for (let i = 0; i < Math.min(fib.length, vals.length); i++) {
        const idx = vals.length - 1 - i;
        if (vals[idx] === "t") tScore += fib[i];
        else xScore += fib[i];
    }
    const total = tScore + xScore;
    return {
        prediction: tScore > xScore ? "t" : "x",
        confidence: (Math.abs(tScore - xScore) / total) * 100,
    };
}

function smartBridgeBreak(vals) {
    if (vals.length < 3) return null;
    const si = detectStreak(vals);
    const streak = si.streak, current = si.current, breakProb = si.breakProb;
    if (streak < 3) return null;
    let breakProbability = breakProb;
    if (streak >= 6) breakProbability = Math.min(breakProbability + 0.15, 0.9);
    else if (streak >= 4) breakProbability = Math.min(breakProbability + 0.1, 0.85);
    else breakProbability = Math.max(breakProbability - 0.15, 0.15);
    const prediction = breakProbability > 0.65
        ? (current === "t" ? "x" : "t")
        : (current === "t" ? "t" : "x");
    return { prediction, confidence: breakProbability * 100, streak, breakProb: breakProbability };
}

function patternDBLookup(vals) {
    if (vals.length < 3) return null;
    const keys = Object.keys(PATTERN_DB).sort((a, b) => b.length - a.length);
    const currentStr = vals.slice(-15).join("");
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (currentStr.endsWith(key)) {
            const data = PATTERN_DB[key];
            return { prediction: data.t > data.x ? "t" : "x", confidence: Math.max(data.t, data.x), pattern: key };
        }
    }
    return null;
}

function detectSpecialPatterns(vals) {
    if (vals.length < 4) return null;
    const last4 = vals.slice(-4);
    if (last4[0] === last4[1] && last4[2] === last4[3] && last4[1] !== last4[2]) {
        return { prediction: last4[3] === "t" ? "t" : "x", confidence: 62, pattern: "AABB" };
    }
    if (vals.length >= 6) {
        let alternating = true;
        for (let i = vals.length - 6; i < vals.length; i++) {
            if (i > vals.length - 6 && vals[i] === vals[i - 1]) { alternating = false; break; }
        }
        if (alternating) return { prediction: vals[vals.length - 1] === "t" ? "x" : "t", confidence: 65, pattern: "1-1" };
    }
    if (vals.length >= 5) {
        const m = vals.slice(-5);
        if (m[0] === m[1] && m[1] !== m[2] && m[3] === m[4] && m[0] === m[3]) {
            return { prediction: m[2], confidence: 62, pattern: "2-1" };
        }
    }
    return null;
}

function predictTaiXiuClassic(history, options = {}) {
    const vals = history.map(v => {
        if (typeof v === "string") {
            const lower = v.toLowerCase();
            if (lower === "t" || lower === "tài" || lower === "tai" || lower === "b" || lower === "banker") return "t";
            if (lower === "x" || lower === "xỉu" || lower === "xiu" || lower === "p" || lower === "player") return "x";
        }
        return v === 1 ? "t" : "x";
    });
    const n = vals.length;
    if (n < 3) return { val: "t", conf: 55, algos: ["Thu thập dữ liệu"], prob_t: 0.52, prob_x: 0.48, streak: 0, pattern: "" };
    let sT = 0, sX = 0;
    const algos = [];
    const last = vals[n - 1];
    const opp = last === "t" ? "x" : "t";
    const streakInfo = detectStreak(vals);
    const streak = streakInfo.streak;

    if (streak >= 6) {
        if (opp === "t") sT += 5.0; else sX += 5.0;
        algos.push(`Bệt Cực Mạnh (${streak})`);
    } else if (streak >= 4) {
        if (opp === "t") sT += 4.0; else sX += 4.0;
        algos.push(`Bệt Mạnh (${streak})`);
    } else if (streak >= 3) {
        if (opp === "t") sT += 3.0; else sX += 3.0;
        algos.push(`Bẻ Cầu (${streak})`);
    } else if (streak === 2) {
        if (last === "t") sT += 2.0; else sX += 2.0;
        algos.push("Theo Cầu (2)");
    } else {
        if (opp === "t") sT += 1.5; else sX += 1.5;
        algos.push("Xen Kẽ");
    }

    const ng = ngramPredict(vals);
    if (ng) {
        const w = ng.len * 0.8 + Math.min(ng.samples, 10) * 0.2;
        if (ng.prediction === "t") sT += w; else sX += w;
        algos.push(`N-Gram(${ng.len}:${ng.ratio})`);
    }

    const wt = weightedTrend(vals);
    if (wt) {
        if (wt.prediction === "t") sT += wt.confidence / 30; else sX += wt.confidence / 30;
        algos.push(`Trend(${wt.confidence.toFixed(0)}%)`);
    }

    const md = meanDeviation(vals);
    if (md) {
        if (md.prediction === "t") sT += md.confidence / 40; else sX += md.confidence / 40;
        algos.push(`Deviation(${md.confidence.toFixed(0)}%)`);
    }

    const cycle = detectCycle(vals);
    if (cycle && cycle.correlation > 0.3) {
        if (cycle.prediction === "t") sT += 2.0; else sX += 2.0;
        algos.push(`Cycle(${cycle.period}:${cycle.correlation.toFixed(2)})`);
    }

    const mk = markovPredict(vals);
    if (mk) {
        const mw = mk.confidence / 30;
        if (mk.prediction === "t") sT += mw; else sX += mw;
        algos.push(`Markov(B${mk.order}:${mk.confidence}%)`);
    }

    const fm = fibonacciMomentum(vals);
    if (fm) {
        if (fm.prediction === "t") sT += 1.5; else sX += 1.5;
        algos.push(`Fibonacci(${fm.confidence.toFixed(0)}%)`);
    }

    const bb = smartBridgeBreak(vals);
    if (bb && streak >= 3) {
        if (bb.prediction === "t") sT += 2.5; else sX += 2.5;
        algos.push(`BridgeBreak(${(bb.breakProb * 100).toFixed(0)}%)`);
    }

    const pdb = patternDBLookup(vals);
    if (pdb) {
        if (pdb.prediction === "t") sT += 2.0; else sX += 2.0;
        algos.push(`PatternDB(${pdb.pattern})`);
    }

    const sp = detectSpecialPatterns(vals);
    if (sp) {
        if (sp.prediction === "t") sT += 1.5; else sX += 1.5;
        algos.push(`Special(${sp.pattern})`);
    }

    const last20 = vals.slice(-20);
    const t20 = last20.filter(v => v === "t").length;
    if (t20 >= 14) sX += 0.5;
    else if (t20 <= 6) sT += 0.5;

    const total = (sT + sX) || 1;
    const val = sT >= sX ? "t" : "x";
    const winScore = Math.max(sT, sX);
    const conf = Math.min(95, Math.max(55, Math.round((winScore / total) * 100)));

    return {
        val,
        conf,
        algos: algos.slice(0, 8),
        prob_t: +(sT / total).toFixed(4),
        prob_x: +(sX / total).toFixed(4),
        streak,
        pattern: streak >= 2 ? (`Bệt ${last} ×${streak}`) : (sp ? sp.pattern : (pdb ? pdb.pattern : "")),
    };
}

// ============================================================================
// PHẦN 2: KIẾN TRÚC 5 LÕI THUẬT TOÁN MỚI HOÀN TOÀN v3.0 (KHÔNG TRÙNG LẶP)
// ============================================================================
function sideLabel(side) {
    if (side === "TAI" || side === "T") return "Tài";
    if (side === "XIU" || side === "X") return "Xỉu";
    return "Không rõ";
}

function oppositeSide(side) {
    return (side === "TAI" || side === "T") ? "XIU" : "TAI";
}

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function arraysEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

function buildRunTimeline(chrono) {
    const runs = [];
    for (const r of chrono) {
        const side = r.tx === "T" ? "TAI" : "XIU";
        const sum = Number.isInteger(r.total) ? r.total : null;
        if (runs.length && runs[runs.length - 1].side === side) {
            const cur = runs[runs.length - 1];
            cur.length += 1;
            if (sum !== null) cur.sums.push(sum);
        } else {
            runs.push({
                side,
                length: 1,
                sums: sum !== null ? [sum] : [],
            });
        }
    }
    return runs;
}

function computeStreakSurvivalStats(runsAll) {
    const completed = runsAll.slice(0, -1);
    if (completed.length < 5) {
        return { s2to3: 0.48, s3to4: 0.48, s4to5: 0.42, s5to6: 0.35, maxRun: 5 };
    }
    const c2 = completed.filter(r => r.length >= 2).length;
    const c3 = completed.filter(r => r.length >= 3).length;
    const c4 = completed.filter(r => r.length >= 4).length;
    const c5 = completed.filter(r => r.length >= 5).length;
    const c6 = completed.filter(r => r.length >= 6).length;
    const maxRun = completed.reduce((m, r) => Math.max(m, r.length), 1);
    return {
        s2to3: (c3 + 1.0) / (c2 + 2.0),
        s3to4: (c4 + 0.9) / (c3 + 1.8),
        s4to5: (c5 + 0.8) / (c4 + 1.6),
        s5to6: (c6 + 0.6) / (c5 + 1.4),
        maxRun,
    };
}

// ----------------------------------------------------------------------------
// LÕI 1: STRUCTURAL BRIDGE & INFLECTION ENGINE
// Bắt nhịp cầu cấu trúc đa tầng, quyết định THEO CẦU vs BẺ CẦU theo năng lượng hạt
// ----------------------------------------------------------------------------
const SYMMETRIC_TEMPLATES = [
    ["1-2-3", [1, 2, 3]],
    ["3-2-1", [3, 2, 1]],
    ["3-2-3", [3, 2, 3]],
    ["4-2-4", [4, 2, 4]],
    ["2-3-2", [2, 3, 2]],
    ["2-4-2", [2, 4, 2]],
    ["3-1-3", [3, 1, 3]],
    ["1-3-1", [1, 3, 1]],
    ["4-1-4", [4, 1, 4]],
    ["1-4-1", [1, 4, 1]],
    ["2-1-2", [2, 1, 2]],
    ["1-2-1", [1, 2, 1]],
];

function coreStructuralBridgeTracker(recent20, chronoAll) {
    if (recent20.length < 4) {
        return {
            name: "Đang dò cầu",
            category: "UNKNOWN",
            action: "NEUTRAL",
            quality: "NEUTRAL",
            pred_side: null,
            prob_tai: 0.5,
            strength: 0,
            streak: 0,
            border_hits: 0,
        };
    }

    const runs20 = buildRunTimeline(recent20);
    const runsAll = buildRunTimeline(chronoAll);
    const lens = runs20.map(r => r.length);
    const curRun = runs20[runs20.length - 1];
    const curSide = curRun.side;
    const curLen = curRun.length;
    const opp = oppositeSide(curSide);
    const curSums = curRun.sums;
    const borderHits = curSums.filter(s => s === 10 || s === 11).length;
    const lastSum = curSums.length ? curSums[curSums.length - 1] : null;
    const prevSum = curSums.length >= 2 ? curSums[curSums.length - 2] : null;
    const survival = computeStreakSurvivalStats(runsAll);

    // Kiểm tra năng lượng điểm số của chuỗi hiện tại (tăng lực hay suy kiệt về 10-11)
    const highEnergy = lastSum !== null && (
        (curSide === "TAI" && lastSum >= 13) ||
        (curSide === "XIU" && lastSum <= 8)
    );
    const decayingEnergy = (
        borderHits >= 2 ||
        (lastSum !== null && prevSum !== null && (
            (curSide === "TAI" && lastSum <= 11 && prevSum > lastSum) ||
            (curSide === "XIU" && lastSum >= 10 && prevSum < lastSum)
        ))
    );

    // 1. Cầu Bệt (curLen >= 3): Phân định rõ THEO BỆT vs BẺ BỆT
    if (curLen >= 3) {
        if (curLen === 3) {
            if (decayingEnergy || (survival.s3to4 < 0.40 && !highEnergy)) {
                return {
                    name: `Bệt ${sideLabel(curSide)} 3 tay (suy lực)`,
                    category: "BET_BE",
                    action: "BE",
                    quality: borderHits <= 1 ? "DEP" : "XAU",
                    pred_side: opp,
                    prob_tai: opp === "TAI" ? 0.69 : 0.31,
                    strength: 0.78,
                    streak: 3,
                    border_hits: borderHits,
                };
            }
            if (borderHits === 0 && (highEnergy || survival.s3to4 >= 0.46)) {
                return {
                    name: `Bệt ${sideLabel(curSide)} 3 tay (lực mạnh)`,
                    category: "BET_THEO",
                    action: "THEO",
                    quality: "DEP",
                    pred_side: curSide,
                    prob_tai: curSide === "TAI" ? 0.71 : 0.29,
                    strength: 0.82,
                    streak: 3,
                    border_hits: borderHits,
                };
            }
        } else if (curLen === 4 || curLen === 5) {
            const survRate = curLen === 4 ? survival.s4to5 : survival.s5to6;
            if (!decayingEnergy && borderHits === 0 && highEnergy && survRate >= 0.42 && curLen < survival.maxRun) {
                return {
                    name: `Bệt thông ${sideLabel(curSide)} (${curLen} tay)`,
                    category: "BET_THEO",
                    action: "THEO",
                    quality: "DEP",
                    pred_side: curSide,
                    prob_tai: curSide === "TAI" ? 0.70 : 0.30,
                    strength: 0.80,
                    streak: curLen,
                    border_hits: borderHits,
                };
            }
            return {
                name: `Bệt ${sideLabel(curSide)} ${curLen} tay (chạm đỉnh)`,
                category: "BET_BE",
                action: "BE",
                quality: "DEP",
                pred_side: opp,
                prob_tai: opp === "TAI" ? 0.71 : 0.29,
                strength: 0.84,
                streak: curLen,
                border_hits: borderHits,
            };
        } else {
            // Bệt >= 6 tay: xác suất gãy rất cao -> Bẻ cầu dứt khoát
            const pBreak = clamp(0.70 + (curLen - 6) * 0.025, 0.70, 0.82);
            return {
                name: `Bệt già ${sideLabel(curSide)} (${curLen} tay)`,
                category: "BET_BE",
                action: "BE",
                quality: "DEP",
                pred_side: opp,
                prob_tai: opp === "TAI" ? pBreak : (1 - pBreak),
                strength: 0.90,
                streak: curLen,
                border_hits: borderHits,
            };
        }
    }

    // 2. Cầu 3-3 chuẩn (cả đang nối và đã đủ cặp)
    if (lens.length >= 2) {
        const l2 = lens.slice(-2);
        const l3 = lens.length >= 3 ? lens.slice(-3) : [];
        if (l3.length === 3 && l3[0] === 3 && l3[1] === 3 && (l3[2] === 1 || l3[2] === 2)) {
            return {
                name: `Cầu 3-3 (nhịp 3 · tay ${l3[2]}/3)`,
                category: "CAU_33",
                action: "THEO",
                quality: borderHits === 0 ? "DEP" : "XAU",
                pred_side: curSide,
                prob_tai: curSide === "TAI" ? 0.72 : 0.28,
                strength: 0.85,
                streak: 6 + l3[2],
                border_hits: borderHits,
            };
        }
        if (l2[0] === 3 && (l2[1] === 1 || l2[1] === 2)) {
            const prevPrev = lens.length >= 3 ? lens[lens.length - 3] : 0;
            if (prevPrev !== 1 && prevPrev !== 2) {
                return {
                    name: `Cầu 3-3 (tay ${l2[1]}/3)`,
                    category: "CAU_33",
                    action: "THEO",
                    quality: borderHits === 0 ? "DEP" : "XAU",
                    pred_side: curSide,
                    prob_tai: curSide === "TAI" ? 0.69 : 0.31,
                    strength: 0.76,
                    streak: 3 + l2[1],
                    border_hits: borderHits,
                };
            }
        }
        if (l2[0] === 3 && l2[1] === 3) {
            return {
                name: "Cầu 3-3 (chốt cặp)",
                category: "CAU_33",
                action: "BE",
                quality: borderHits <= 1 ? "DEP" : "XAU",
                pred_side: opp,
                prob_tai: opp === "TAI" ? 0.71 : 0.29,
                strength: 0.82,
                streak: 6,
                border_hits: borderHits,
            };
        }
    }

    // 3. Cầu 2-2 chuẩn (xử lý trọn vẹn cả đang lên cặp [2,2,1] và chốt cặp [2,2])
    if (lens.length >= 2) {
        if (curLen === 1 && lens.length >= 3) {
            let priorTwos = 0;
            for (let i = lens.length - 2; i >= 0; i--) {
                if (lens[i] === 2) priorTwos++;
                else break;
            }
            if (priorTwos >= 2 && priorTwos <= 3) {
                return {
                    name: `Cầu 2-2 (cặp ${priorTwos + 1} · tay 1/2)`,
                    category: "CAU_22",
                    action: "THEO",
                    quality: borderHits === 0 ? "DEP" : "XAU",
                    pred_side: curSide,
                    prob_tai: curSide === "TAI" ? 0.72 : 0.28,
                    strength: 0.85,
                    streak: priorTwos * 2 + 1,
                    border_hits: borderHits,
                };
            }
        }
        let trailingTwos = 0;
        for (let i = lens.length - 1; i >= 0; i--) {
            if (lens[i] === 2) trailingTwos++;
            else break;
        }
        if (trailingTwos >= 2) {
            if (trailingTwos <= 3) {
                return {
                    name: `Cầu 2-2 (${trailingTwos} cặp · Đẹp)`,
                    category: "CAU_22",
                    action: "BE",
                    quality: borderHits === 0 ? "DEP" : "XAU",
                    pred_side: opp,
                    prob_tai: opp === "TAI" ? 0.71 : 0.29,
                    strength: 0.84,
                    streak: trailingTwos * 2,
                    border_hits: borderHits,
                };
            }
            return {
                name: `Cầu 2-2 (${trailingTwos} cặp · Bẻ nhịp)`,
                category: "CAU_22",
                action: "THEO",
                quality: "XAU",
                pred_side: curSide,
                prob_tai: curSide === "TAI" ? 0.65 : 0.35,
                strength: 0.68,
                streak: trailingTwos * 2,
                border_hits: borderHits,
            };
        }
    }

    // 4. Cầu 1-1 chuẩn (tính chính xác số nhịp xen kẽ liên tiếp ở cuối)
    let altLen = 1;
    for (let i = recent20.length - 1; i >= 1; i--) {
        if (recent20[i].tx !== recent20[i - 1].tx) altLen++;
        else break;
    }
    if (altLen >= 4) {
        if (altLen <= 6 && borderHits === 0) {
            return {
                name: `Cầu 1-1 (${altLen} nhịp · Đẹp)`,
                category: "CAU_11",
                action: "THEO",
                quality: "DEP",
                pred_side: opp,
                prob_tai: opp === "TAI" ? 0.72 : 0.28,
                strength: 0.85,
                streak: altLen,
                border_hits: borderHits,
            };
        }
        return {
            name: `Cầu 1-1 (${altLen} nhịp · Bẻ cầu)`,
            category: "CAU_11",
            action: "BE",
            quality: altLen >= 7 ? "DEP" : "XAU",
            pred_side: curSide,
            prob_tai: curSide === "TAI" ? 0.68 : 0.32,
            strength: 0.76,
            streak: altLen,
            border_hits: borderHits,
        };
    }

    // 5. Cầu Nghiêng / Cầu 1 Chân (1 cửa chạy chuỗi 2-5 tay, cửa kia chỉ 1 tay rồi gãy)
    if (runs20.length >= 5) {
        const tailRuns = runs20.slice(-6);
        const tLens = tailRuns.filter(r => r.side === "TAI").map(r => r.length);
        const xLens = tailRuns.filter(r => r.side === "XIU").map(r => r.length);
        if (tLens.length >= 2 && xLens.length >= 2) {
            const avgT = tLens.reduce((a, b) => a + b, 0) / tLens.length;
            const avgX = xLens.reduce((a, b) => a + b, 0) / xLens.length;
            if (avgT >= 2.4 && avgX <= 1.25) {
                if (curSide === "XIU" && curLen === 1) {
                    return {
                        name: "Cầu nghiêng Tài (1 chân Xỉu)",
                        category: "CAU_NGHIENG",
                        action: "BE",
                        quality: "DEP",
                        pred_side: "TAI",
                        prob_tai: 0.72,
                        strength: 0.84,
                        streak: 1,
                        border_hits: borderHits,
                    };
                }
                if (curSide === "TAI" && curLen <= 2) {
                    return {
                        name: `Cầu nghiêng Tài (tay ${curLen})`,
                        category: "CAU_NGHIENG",
                        action: "THEO",
                        quality: "DEP",
                        pred_side: "TAI",
                        prob_tai: 0.69,
                        strength: 0.78,
                        streak: curLen,
                        border_hits: borderHits,
                    };
                }
            } else if (avgX >= 2.4 && avgT <= 1.25) {
                if (curSide === "TAI" && curLen === 1) {
                    return {
                        name: "Cầu nghiêng Xỉu (1 chân Tài)",
                        category: "CAU_NGHIENG",
                        action: "BE",
                        quality: "DEP",
                        pred_side: "XIU",
                        prob_tai: 0.28,
                        strength: 0.84,
                        streak: 1,
                        border_hits: borderHits,
                    };
                }
                if (curSide === "XIU" && curLen <= 2) {
                    return {
                        name: `Cầu nghiêng Xỉu (tay ${curLen})`,
                        category: "CAU_NGHIENG",
                        action: "THEO",
                        quality: "DEP",
                        pred_side: "XIU",
                        prob_tai: 0.31,
                        strength: 0.78,
                        streak: curLen,
                        border_hits: borderHits,
                    };
                }
            }
        }
    }

    // 6. Mẫu cầu đối xứng & tiến lùi (1-2-1, 2-1-2, 1-2-3, 3-2-1, 3-2-3...)
    for (const [tplName, tpl] of SYMMETRIC_TEMPLATES) {
        const m = tpl.length;
        if (lens.length >= m) {
            const tail = lens.slice(-m);
            if (arraysEqual(tail.slice(0, -1), tpl.slice(0, -1)) && tail[m - 1] < tpl[m - 1]) {
                return {
                    name: `Cầu ${tplName} (tay ${tail[m - 1]}/${tpl[m - 1]})`,
                    category: "TEMPLATE",
                    action: "THEO",
                    quality: borderHits <= 1 ? "DEP" : "XAU",
                    pred_side: curSide,
                    prob_tai: curSide === "TAI" ? 0.70 : 0.30,
                    strength: 0.80,
                    streak: curLen,
                    border_hits: borderHits,
                };
            }
            if (arraysEqual(tail, tpl)) {
                return {
                    name: `Cầu ${tplName} (đủ nhịp)`,
                    category: "TEMPLATE",
                    action: "BE",
                    quality: borderHits <= 1 ? "DEP" : "XAU",
                    pred_side: opp,
                    prob_tai: opp === "TAI" ? 0.70 : 0.30,
                    strength: 0.80,
                    streak: curLen,
                    border_hits: borderHits,
                };
            }
        }
    }

    const tailStr = lens.slice(-3).join("-");
    return {
        name: `Nhịp tự do [${tailStr}]`,
        category: "FREE",
        action: "NEUTRAL",
        quality: borderHits >= 2 ? "XAU" : "NEUTRAL",
        pred_side: null,
        prob_tai: 0.5,
        strength: 0,
        streak: curLen,
        border_hits: borderHits,
    };
}

// ----------------------------------------------------------------------------
// LÕI 2: DICE PHYSICS & POINT TRAJECTORY ENGINE (HOÀN TOÀN MỚI)
// Phân tích động lực học 3 hạt xúc xắc, EMA điểm số, vận tốc điểm & bộ hạt trùng
// ----------------------------------------------------------------------------
function coreDicePhysicsAndMomentum(recent20, chronoAll) {
    const n20 = recent20.length;
    if (n20 < 5) {
        return { prob_tai: 0.5, pred_side: null, strength: 0, note: "XX: chờ dữ liệu", has_exact: false };
    }

    const sums = recent20.map(r => r.total);
    const latest = recent20[n20 - 1];
    const latestSum = latest.total;

    // 1. EMA ngắn hạn (3 phiên) và trung hạn (8 phiên) quanh trục 10.5
    let ema3 = sums[0];
    let ema8 = sums[0];
    for (let i = 1; i < n20; i++) {
        ema3 = 0.50 * sums[i] + 0.50 * ema3;
        ema8 = 0.22 * sums[i] + 0.78 * ema8;
    }
    const centerBias = (ema3 - 10.5) / 7.5;     // [-1, +1]
    const velocityBias = (ema3 - ema8) / 6.0;    // [-1, +1]

    // 2. Tỷ lệ mặt hạt lớn [4,5,6] vs mặt hạt nhỏ [1,2,3] trong 5 phiên gần nhất
    const last5 = recent20.slice(-5);
    let highPips = 0, lowPips = 0;
    for (const r of last5) {
        if (Array.isArray(r.dice) && r.dice.length === 3) {
            for (const d of r.dice) {
                if (d >= 4) highPips++;
                else lowPips++;
            }
        }
    }
    const pipBias = (highPips + lowPips) > 0
        ? (highPips - lowPips) / (highPips + lowPips)
        : 0;

    // 3. Đối chiếu điểm số & bộ 3 hạt trùng khớp (20p ưu tiên + 200p làm nền)
    let histNum = 0, histDen = 0, exactSamples = 0;
    const notes = [];

    if (Number.isInteger(latestSum)) {
        let t20 = 0, x20 = 0, c20 = 0;
        for (let i = 0; i < n20 - 1; i++) {
            if (recent20[i].total === latestSum) {
                const dist = (n20 - 1) - i;
                const w = Math.exp(-0.12 * (dist - 1));
                c20++;
                if (recent20[i + 1].tx === "T") t20 += w;
                else x20 += w;
            }
        }
        if (c20 >= 1) {
            const p20 = (t20 + 1.3) / (t20 + x20 + 2.6);
            const w20 = c20 >= 2 ? 2.2 : 1.0;
            histNum += p20 * w20;
            histDen += w20;
            if (c20 >= 2) exactSamples += c20;
            notes.push(`Điểm ${latestSum}: ${Math.round(t20 * 10) / 10}T/${Math.round(x20 * 10) / 10}X`);
        }

        if (chronoAll.length > 25) {
            let tAll = 0, xAll = 0, cAll = 0;
            for (let i = 0; i < chronoAll.length - 1; i++) {
                if (chronoAll[i].total === latestSum) {
                    const dist = (chronoAll.length - 1) - i;
                    const w = Math.exp(-0.02 * dist);
                    cAll++;
                    if (chronoAll[i + 1].tx === "T") tAll += w;
                    else xAll += w;
                }
            }
            if (cAll >= 3) {
                const pAll = (tAll + 2.0) / (tAll + xAll + 4.0);
                histNum += pAll * 1.8;
                histDen += 1.8;
            }
        }
    }

    if (Array.isArray(latest.dice) && latest.dice.length === 3) {
        const sig = [...latest.dice].sort((a, b) => a - b).join("-");
        let td = 0, xd = 0, cd = 0;
        for (let i = 0; i < chronoAll.length - 1; i++) {
            const di = chronoAll[i].dice;
            if (Array.isArray(di) && di.length === 3 && [...di].sort((a, b) => a - b).join("-") === sig) {
                const dist = (chronoAll.length - 1) - i;
                const w = dist <= 20 ? 1.5 : Math.exp(-0.025 * dist);
                cd++;
                if (chronoAll[i + 1].tx === "T") td += w;
                else xd += w;
            }
        }
        if (cd >= 2) {
            const pDice = (td + 1.2) / (td + xd + 2.4);
            histNum += pDice * 1.6;
            histDen += 1.6;
            exactSamples += cd;
            notes.push(`Hạt [${sig}]: ${cd} mẫu`);
        }
    }

    const physProbTai = clamp(0.5 + 0.16 * centerBias + 0.12 * velocityBias + 0.10 * pipBias, 0.25, 0.75);
    const histProbTai = histDen > 0 ? (histNum / histDen) : 0.5;
    const combinedPTai = histDen > 0
        ? (0.55 * physProbTai + 0.45 * histProbTai)
        : physProbTai;

    const edge = Math.abs(combinedPTai - 0.5);
    const predSide = edge >= 0.045 ? (combinedPTai > 0.5 ? "TAI" : "XIU") : null;
    const noteStr = notes.length
        ? notes.slice(0, 2).join(" · ")
        : `EMA ${ema3.toFixed(1)}đ · Hạt ${highPips}L/${lowPips}N`;

    return {
        prob_tai: combinedPTai,
        pred_side: predSide,
        strength: clamp(edge * 4.5, 0, 1),
        note: noteStr,
        has_exact: exactSamples >= 2,
    };
}

// ----------------------------------------------------------------------------
// LÕI 3: MULTI-SCALE TABLE REGIME DETECTOR (BỘ NHẬN DIỆN TRẠNG THÁI BÀN)
// Phân biệt rõ: Bàn Bệt (Trend) / Bàn Nhảy Nhịp (Chop) / Bàn Lệch Cực Đại
// ----------------------------------------------------------------------------
function coreMultiScaleRegimeDetector(recent20, chronoAll) {
    if (recent20.length < 8) {
        return {
            regime: "INIT",
            flipRate: 0.5,
            prob_tai: 0.5,
            pred_side: null,
            strength: 0,
            tag: "",
        };
    }

    const last12 = recent20.slice(-12);
    let flips12 = 0;
    for (let i = 1; i < last12.length; i++) {
        if (last12[i].tx !== last12[i - 1].tx) flips12++;
    }
    const flipRate = flips12 / (last12.length - 1);

    const lastSide = recent20[recent20.length - 1].tx === "T" ? "TAI" : "XIU";
    const oppSide = oppositeSide(lastSide);

    const t20 = recent20.filter(r => r.tx === "T").length;
    const x20 = recent20.length - t20;
    const imbalance20 = (t20 - x20) / recent20.length; // [-1, +1]

    // Trường hợp 1: Lệch cửa cực đại trong 20 phiên (>= 15/5 hoặc <= 5/15) -> Hồi quy cân bằng
    if (Math.abs(imbalance20) >= 0.50) {
        const revSide = imbalance20 > 0 ? "XIU" : "TAI";
        const pT = revSide === "TAI" ? 0.66 : 0.34;
        return {
            regime: "EXTREME_IMBALANCE",
            flipRate,
            prob_tai: pT,
            pred_side: revSide,
            strength: 0.75,
            tag: `LệchCựcĐại(${t20}T/${x20}X)`,
        };
    }

    // Trường hợp 2: Bàn Bệt / Xu hướng mạnh (flipRate <= 0.36) -> Đánh thuận dòng chảy
    if (flipRate <= 0.36) {
        const pT = lastSide === "TAI" ? 0.66 : 0.34;
        return {
            regime: "TREND_BET",
            flipRate,
            prob_tai: pT,
            pred_side: lastSide,
            strength: 0.72,
            tag: `BànBệt(${Math.round((1 - flipRate) * 100)}%)`,
        };
    }

    // Trường hợp 3: Bàn Nhảy Nhịp / Đảo liên tục (flipRate >= 0.64) -> Đánh đảo chiều
    if (flipRate >= 0.64) {
        const pT = oppSide === "TAI" ? 0.66 : 0.34;
        return {
            regime: "CHOP_11",
            flipRate,
            prob_tai: pT,
            pred_side: oppSide,
            strength: 0.72,
            tag: `BànNhảy(${Math.round(flipRate * 100)}%)`,
        };
    }

    return {
        regime: "MIXED",
        flipRate,
        prob_tai: 0.5,
        pred_side: null,
        strength: 0,
        tag: "",
    };
}

// ----------------------------------------------------------------------------
// LÕI 4: VARIABLE-ORDER CONTEXT & RUN-TRANSITION MATCHER (THAY THẾ N-GRAM/MARKOV CŨ)
// Khớp đồng thời chuỗi kết quả (bậc 2->5) và chuỗi độ dài nhịp (bậc 2->3)
// ----------------------------------------------------------------------------
function coreSequenceContextMatcher(chronoAll) {
    const n = chronoAll.length;
    if (n < 10) {
        return { prob_tai: 0.5, pred_side: null, strength: 0, tag: "" };
    }

    const vals = chronoAll.map(r => r.tx === "T" ? "t" : "x");
    let numT = 0, denW = 0, bestTag = "", bestEdge = 0;

    // A. Khớp chuỗi ký hiệu T/X bậc 2 -> 5 có trọng số suy giảm thời gian
    for (let len = 2; len <= 5; len++) {
        if (n < len + 4) continue;
        const target = vals.slice(-len).join("");
        let tw = 0, xw = 0, hits = 0;
        for (let i = 0; i < n - len; i++) {
            if (vals.slice(i, i + len).join("") === target) {
                const age = (n - len) - i;
                const rec = Math.exp(-0.025 * age);
                hits++;
                if (vals[i + len] === "t") tw += rec;
                else xw += rec;
            }
        }
        if (hits >= 3) {
            const pT = (tw + 1.2) / (tw + xw + 2.4);
            const edge = Math.abs(pT - 0.5);
            if (edge >= 0.05) {
                const w = (0.7 + len * 0.35) * (edge * 2);
                numT += pT * w;
                denW += w;
                if (edge > bestEdge) {
                    bestEdge = edge;
                    bestTag = `NgữCảnh${len}(${Math.round(Math.max(pT, 1 - pT) * 100)}%)`;
                }
            }
        }
    }

    // B. Khớp chuỗi độ dài nhịp (Run-Length Transition): ví dụ [3, 1] hay [2, 2] trong quá khứ hay đi tiếp thế nào
    const runs = buildRunTimeline(chronoAll);
    if (runs.length >= 6) {
        const curRun = runs[runs.length - 1];
        const prevRun = runs[runs.length - 2];
        let contW = 0, flipW = 0, runHits = 0;
        for (let i = 1; i < runs.length - 1; i++) {
            if (runs[i - 1].length === prevRun.length && runs[i].length >= curRun.length) {
                const age = (runs.length - 1) - i;
                const rec = Math.exp(-0.08 * age);
                runHits++;
                if (runs[i].length > curRun.length) contW += rec;
                else flipW += rec;
            }
        }
        if (runHits >= 3) {
            const pCont = (contW + 1.0) / (contW + flipW + 2.0);
            const pT = curRun.side === "TAI" ? pCont : (1 - pCont);
            const edge = Math.abs(pT - 0.5);
            if (edge >= 0.05) {
                const w = 1.4 * (edge * 2);
                numT += pT * w;
                denW += w;
                if (edge > bestEdge) {
                    bestEdge = edge;
                    bestTag = `Nhịp[${prevRun.length}-${curRun.length}](${runHits}m)`;
                }
            }
        }
    }

    if (denW <= 1e-6) {
        return { prob_tai: 0.5, pred_side: null, strength: 0, tag: "" };
    }

    const finalPT = numT / denW;
    const edge = Math.abs(finalPT - 0.5);
    const predSide = edge >= 0.045 ? (finalPT > 0.5 ? "TAI" : "XIU") : null;
    return {
        prob_tai: finalPT,
        pred_side: predSide,
        strength: clamp(edge * 4.5, 0, 1),
        tag: predSide ? bestTag : "",
    };
}

// ============================================================================
// PHẦN 3: BỘ NÃO TRUNG TÂM SUPER HYBRID AI ENGINE v3.0 (5 LÕI ĐỘC LẬP)
// ============================================================================
class SuperHybridAIEngine {
    constructor() {
        this.baseWeights = {
            bridge: 2.10,
            dice_physics: 1.45,
            regime: 1.30,
            context: 1.15,
        };
        this.weights = { ...this.baseWeights };
        this.coreHitWindow = {
            bridge: [],
            dice_physics: [],
            regime: [],
            context: [],
        };
        this.lastModelPreds = null;
        this.lastDirectSide = null;
        this.directWindow = [];     // 1 = Thuận nhịp thắng, 0 = Thuận nhịp thua
        this.contrarianWindow = []; // 1 = Đảo nhịp thắng, 0 = Đảo nhịp thua
        this.consecutiveLosses = 0;
        this.phaseInverted = false;
        this.calibrated = false;
    }

    _updateCoreWeights() {
        for (const [key, baseW] of Object.entries(this.baseWeights)) {
            const arr = this.coreHitWindow[key] || [];
            if (arr.length < 3) {
                this.weights[key] = baseW;
                continue;
            }
            let wHit = 0, wTot = 0;
            for (let i = 0; i < arr.length; i++) {
                const rec = Math.pow(1.12, i);
                wTot += rec;
                if (arr[i] === 1) wHit += rec;
            }
            const acc = wHit / Math.max(1e-6, wTot);
            // Tự thưởng mạnh lõi đang bắt trúng bàn (acc >= 0.65 -> 1.65x), hạ thấp lõi đang sai (acc <= 0.30 -> 0.30x)
            const mult = clamp(0.25 + Math.pow(acc / 0.50, 1.75) * 0.75, 0.25, 1.85);
            this.weights[key] = +(baseW * mult).toFixed(4);
        }
    }

    _recordCoreFeedback(actualSide, modelPreds) {
        if (!modelPreds) return;
        for (const [key, predSide] of Object.entries(modelPreds)) {
            if ((predSide === "TAI" || predSide === "XIU") && this.coreHitWindow[key]) {
                const hit = predSide === actualSide ? 1 : 0;
                this.coreHitWindow[key].push(hit);
                if (this.coreHitWindow[key].length > 12) {
                    this.coreHitWindow[key].shift();
                }
            }
        }
        this._updateCoreWeights();
    }

    updateActual(actualTx, predictedTx = null) {
        const actualSide = actualTx === "T" ? "TAI" : "XIU";

        if (this.lastDirectSide === "TAI" || this.lastDirectSide === "XIU") {
            const directWon = this.lastDirectSide === actualSide ? 1 : 0;
            this.directWindow.push(directWon);
            this.contrarianWindow.push(1 - directWon);
            if (this.directWindow.length > 8) this.directWindow.shift();
            if (this.contrarianWindow.length > 8) this.contrarianWindow.shift();
            this.lastDirectSide = null;
        }

        if (predictedTx === "T" || predictedTx === "X") {
            if (predictedTx === actualTx) {
                this.consecutiveLosses = 0;
            } else {
                this.consecutiveLosses += 1;
            }
        }

        // Quản lý trạng thái Đảo Nhịp thông minh dựa trên hiệu suất đối chiếu thực tế 8 phiên
        if (this.directWindow.length >= 5) {
            const dAcc = this.directWindow.reduce((a, b) => a + b, 0) / this.directWindow.length;
            const cAcc = this.contrarianWindow.reduce((a, b) => a + b, 0) / this.contrarianWindow.length;
            if (!this.phaseInverted) {
                if (this.consecutiveLosses >= 3 && cAcc >= 0.65 && dAcc <= 0.35) {
                    this.phaseInverted = true;
                }
            } else {
                // Thoát ngay khi chế độ Đảo Nhịp gãy 2 tay hoặc Thuận Nhịp phục hồi >= 50%
                if (this.consecutiveLosses >= 2 || dAcc >= 0.50) {
                    this.phaseInverted = false;
                }
            }
        }

        if (this.lastModelPreds) {
            this._recordCoreFeedback(actualSide, this.lastModelPreds);
            this.lastModelPreds = null;
        }
    }

    warmStartCalibrate(chronoAll) {
        if (this.calibrated || chronoAll.length < 25) return;
        const startIdx = Math.max(15, chronoAll.length - 25);
        const phaseStartIdx = Math.max(startIdx, chronoAll.length - 8);
        for (let i = startIdx; i < chronoAll.length; i++) {
            const sub = chronoAll.slice(0, i);
            const res = this._computeRaw(sub, false);
            const actualTx = chronoAll[i].tx;
            const actualSide = actualTx === "T" ? "TAI" : "XIU";
            this._recordCoreFeedback(actualSide, res.modelPreds);
            if (i >= phaseStartIdx) {
                this.lastDirectSide = res._directSide;
                this.updateActual(actualTx, res.rawPrediction);
            }
        }
        this.calibrated = true;
    }

    _computeRaw(chronoAll, recordState = true) {
        const chrono = chronoAll.slice(-MAX_STORE_ROUNDS);
        const latest = chrono[chrono.length - 1];
        const recent20 = chrono.slice(-WINDOW_20_ROUNDS);
        const valsAll = chrono.map(r => (r.tx === "T" ? "t" : "x"));

        // Bảo vệ khởi động lạnh (< 5 phiên)
        if (chrono.length < 5) {
            const si = detectStreak(valsAll);
            const pick = si.streak >= 3
                ? (si.current === "t" ? "x" : "t")
                : (si.streak === 2 ? si.current : (valsAll[valsAll.length - 1] === "t" ? "x" : "t"));
            const rawPred = pick.toUpperCase();
            return {
                prediction: rawPred === "T" ? "tai" : "xiu",
                rawPrediction: rawPred,
                confidence: 55,
                tai_pct: rawPred === "T" ? 55 : 45,
                xiu_pct: rawPred === "X" ? 55 : 45,
                prob_t: rawPred === "T" ? 0.55 : 0.45,
                prob_x: rawPred === "X" ? 0.55 : 0.45,
                score_t: rawPred === "T" ? 1.1 : 0.9,
                score_x: rawPred === "X" ? 1.1 : 0.9,
                streak: si.streak || 0,
                pattern: valsAll.join(""),
                bridge_name: "Đang gom dữ liệu",
                is_too_bad: false,
                advice_status: "⏳ Đang gom đủ 5 phiên",
                algos: [`Khởi động (${chrono.length}/5 phiên)`],
                modelPreds: {},
                _directSide: rawPred === "T" ? "TAI" : "XIU",
            };
        }

        // Chạy 4 lõi phân tích trực giao hoàn toàn mới (không dùng lại thuật toán cũ)
        const bridgeCore = coreStructuralBridgeTracker(recent20, chrono);
        const diceCore = coreDicePhysicsAndMomentum(recent20, chrono);
        const regimeCore = coreMultiScaleRegimeDetector(recent20, chrono);
        const contextCore = coreSequenceContextMatcher(chrono);

        const coreOutputs = {
            bridge: bridgeCore,
            dice_physics: diceCore,
            regime: regimeCore,
            context: contextCore,
        };

        const modelPreds = {
            bridge: bridgeCore.pred_side || null,
            dice_physics: diceCore.pred_side || null,
            regime: regimeCore.pred_side || null,
            context: contextCore.pred_side || null,
        };

        // Điều phối trọng số động theo trạng thái bàn thực tế
        const effW = { ...this.weights };
        if (bridgeCore.pred_side && bridgeCore.quality === "DEP") {
            effW.bridge *= 1.45;
        } else if (bridgeCore.quality === "XAU") {
            effW.bridge *= 0.60;
        }

        if (regimeCore.regime === "TREND_BET") {
            // Khi bàn đang bệt mạnh, tăng trọng số cho cầu & động lực điểm số
            effW.bridge *= 1.20;
            effW.dice_physics *= 1.20;
        } else if (regimeCore.regime === "CHOP_11") {
            // Khi bàn đang nhảy 1-1, ưu tiên cầu cấu trúc & trạng thái bàn
            effW.bridge *= 1.25;
            effW.regime *= 1.20;
        }

        // Tổng hợp xác suất Bayesian từ các lõi có tín hiệu rõ ràng
        let numTai = 0, denW = 0, taiVoteW = 0, xiuVoteW = 0, activeCores = 0;
        for (const [k, out] of Object.entries(coreOutputs)) {
            if (out.pred_side === "TAI" || out.pred_side === "XIU") {
                const pT = Number(out.prob_tai ?? 0.5);
                const strengthBoost = 0.70 + 0.60 * Number(out.strength ?? 0.5);
                const w = (effW[k] || 1.0) * strengthBoost;
                numTai += w * pT;
                denW += w;
                activeCores++;
                if (out.pred_side === "TAI") taiVoteW += w;
                else xiuVoteW += w;
            }
        }

        let directPTai = denW > 0 ? (numTai / denW) : 0.5;
        directPTai = clamp(directPTai, 0.14, 0.86);

        let directSide;
        if (Math.abs(directPTai - 0.5) < 0.015) {
            directSide = bridgeCore.pred_side || diceCore.pred_side || regimeCore.pred_side || (latest.tx === "T" ? "XIU" : "TAI");
            directPTai = directSide === "TAI" ? 0.53 : 0.47;
        } else {
            directSide = directPTai > 0.5 ? "TAI" : "XIU";
        }

        // Áp dụng bộ điều khiển Đảo Pha nếu bàn đang bẻ ngược toàn bộ thuật toán thuận
        let finalPTai = this.phaseInverted ? (1.0 - directPTai) : directPTai;
        let predSide = this.phaseInverted ? oppositeSide(directSide) : directSide;

        let taiPct = Math.round(finalPTai * 100);
        if (taiPct === 50) taiPct = predSide === "TAI" ? 52 : 48;
        const xiuPct = 100 - taiPct;
        const confPct = predSide === "TAI" ? taiPct : xiuPct;

        const totVote = taiVoteW + xiuVoteW;
        const rawConsensus = totVote > 0
            ? (directSide === "TAI" ? taiVoteW : xiuVoteW) / totVote
            : 0.5;

        // Bộ lọc cầu xấu / bàn loạn (isTooBad)
        const border20 = recent20.filter(r => r.total === 10 || r.total === 11).length;
        const bridgeDiceConflict = (
            (bridgeCore.pred_side === "TAI" || bridgeCore.pred_side === "XIU") &&
            (diceCore.pred_side === "TAI" || diceCore.pred_side === "XIU") &&
            bridgeCore.pred_side !== diceCore.pred_side
        );

        let isTooBad = false;
        const badReasons = [];
        if (activeCores === 0) {
            isTooBad = true;
            badReasons.push("Chưa hình thành cầu, chờ nhịp");
        } else if (bridgeCore.quality === "XAU" && confPct < 63) {
            isTooBad = true;
            badReasons.push("Cầu chạm nút biên 10-11");
        } else if (border20 >= 6 && confPct < 64) {
            isTooBad = true;
            badReasons.push(`Bàn kẹt nút 10/11 (${border20}/20p)`);
        } else if (rawConsensus < 0.58 && confPct < 61) {
            isTooBad = true;
            badReasons.push("Các lõi đang phân tán");
        } else if (bridgeDiceConflict && confPct < 60) {
            isTooBad = true;
            badReasons.push("Nhịp cầu & xúc xắc lệch pha");
        } else if (confPct <= 55) {
            isTooBad = true;
            badReasons.push("Tín hiệu mỏng, đứng ngoài");
        }

        const actionLabel = this.phaseInverted
            ? "Đảo pha"
            : (bridgeCore.action === "BE" ? "Bẻ cầu" : (bridgeCore.action === "THEO" ? "Theo cầu" : "Động lực"));

        const adviceStatus = isTooBad
            ? `⚠️ CẦU XẤU - KHÔNG NÊN THEO (${badReasons[0]})`
            : `✅ CẦU ĐẸP [${actionLabel}] - CÓ THỂ THEO (${sideLabel(predSide)} · ${confPct}%)`;

        const algos = [
            `Cầu: ${bridgeCore.name}`,
            this.phaseInverted ? "🔄 ĐảoPha" : "",
            diceCore.note,
            regimeCore.tag,
            contextCore.tag,
            `Đồng thuận ${Math.round(rawConsensus * 100)}%`,
        ].filter(Boolean);

        if (recordState) {
            this.lastModelPreds = modelPreds;
            this.lastDirectSide = directSide;
        }

        const rawPred = predSide === "TAI" ? "T" : "X";
        return {
            prediction: rawPred === "T" ? "tai" : "xiu",
            rawPrediction: rawPred,
            confidence: confPct,
            tai_pct: taiPct,
            xiu_pct: xiuPct,
            prob_t: +(finalPTai).toFixed(4),
            prob_x: +(1 - finalPTai).toFixed(4),
            score_t: +taiVoteW.toFixed(2),
            score_x: +xiuVoteW.toFixed(2),
            streak: bridgeCore.streak || 0,
            pattern: valsAll.slice(-4).join(""),
            bridge_name: bridgeCore.name,
            is_too_bad: isTooBad,
            advice_status: adviceStatus,
            algos,
            modelPreds,
            _directSide: directSide,
        };
    }

    predict(chronoAll) {
        if (!this.calibrated && chronoAll.length >= 25) {
            this.warmStartCalibrate(chronoAll);
        }
        return this._computeRaw(chronoAll, true);
    }
}
