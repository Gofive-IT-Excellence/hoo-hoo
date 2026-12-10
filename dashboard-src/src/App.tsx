"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Status = "SUCCESS" | "ERROR";
type Log = {
  id: number;
  timestamp: string;
  flow_name: string;
  system_type: string;
  file_name: string;
  user_input: string;
  bot_output: string;
  wrong_count: number;
  duration_ms: number;
  status: Status;
  model: string;
  metadata: Record<string, unknown>;
  user: string;
};

const nav = [
  ["Overview", "ภาพรวม", "⌂"], ["Activity", "กิจกรรม", "↗"], ["Performance", "ประสิทธิภาพ", "◫"],
  ["Errors", "ข้อผิดพลาด", "!"], ["Reports", "รายงาน", "▤"], ["Settings", "ตั้งค่า", "⚙"],
] as const;

function LineCanvas({ area = false, values = [] }: { area?: boolean; values?: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const box = canvas.getBoundingClientRect();
    canvas.width = box.width * dpr; canvas.height = box.height * dpr;
    ctx.scale(dpr, dpr);
    const w = box.width, h = box.height, pad = 10;
    ctx.strokeStyle = "rgba(168,216,232,.12)"; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, h * i / 4); ctx.lineTo(w, h * i / 4); ctx.stroke(); }
    const series = values.length > 1 ? values : [0, 0];
    const max = Math.max(...series, 1);
    const pts = series.map((v, i) => [pad + i * (w - pad * 2) / (series.length - 1), h - pad - v / max * (h - pad * 2)]);
    if (area) {
      const grad = ctx.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, "rgba(111,211,245,.38)"); grad.addColorStop(1, "rgba(111,211,245,0)");
      ctx.beginPath(); ctx.moveTo(pts[0][0], h); pts.forEach(p => ctx.lineTo(p[0], p[1])); ctx.lineTo(pts[pts.length - 1][0], h); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    }
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.strokeStyle = "#6FD3F5"; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.stroke();
    pts.slice(-1).forEach(p => { ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, Math.PI * 2); ctx.fillStyle = "#dff8ff"; ctx.fill(); });
  }, [area, values]);
  return <canvas ref={ref} className="line-canvas" aria-label={area ? "Area usage chart" : "Line usage chart"} />;
}

function Spark({ values }: { values: number[] }) {
  return <div className="spark" aria-hidden="true">{values.map((v, i) => <i key={i} style={{ height: `${v}%` }} />)}</div>;
}

function StatusPill({ status }: { status: Status }) {
  return <span className={`status ${status.toLowerCase()}`}><i />{status === "SUCCESS" ? "สำเร็จ" : "ผิดพลาด"}</span>;
}

const modeNames = ["ตรวจคำผิดจากภาพ", "เปรียบเทียบ 2 ไฟล์", "ตรวจคำผิดจากเอกสาร", "HOO HOO Chat"];
function displayFlowName(name: string) {
  if (["OCR Single", "OCR Smart Proofreader", "OCR ตรวจไฟล์ภาพ", "ตรวจคำผิดจากภาพ"].includes(name)) return modeNames[0];
  if (["thai-ocr-compare", "OCR Compare", "เปรียบเทียบ 2 ไฟล์"].includes(name)) return modeNames[1];
  if (["OCR Text", "Text Proofreader TXT DOCX", "ตรวจคำผิดจากเอกสาร"].includes(name)) return modeNames[2];
  if (name === "HOO HOO Chat") return modeNames[3];
  return "";
}

function safeMetadata(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return { raw: value };
  }
}

function Home() {
  const [page, setPage] = useState("Overview");
  const [logs, setLogs] = useState<Log[]>([]);
  const [range, setRange] = useState("All time");
  const [search, setSearch] = useState("");
  const [paused, setPaused] = useState(false);
  const [toast, setToast] = useState("");
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [flowFilter, setFlowFilter] = useState("All workflows");
  const [statusFilter, setStatusFilter] = useState("All status");
  const [selectedLog, setSelectedLog] = useState<Log | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    const poll = async () => {
      if (paused) return;
      try {
        const r = await fetch("/api/logs", { cache: "no-store" });
        if (r.ok) {
          const data = await r.json();
          const rows = (Array.isArray(data) ? data : data.logs || []).map((row: Log & { metadata?: string | Record<string, unknown> }, index: number) => ({
            ...row,
            flow_name: displayFlowName(row.flow_name || ""),
            status: String(row.status || "SUCCESS").toUpperCase(),
            id: row.id ?? index + 1,
            wrong_count: Number(row.wrong_count || 0),
            duration_ms: Number(row.duration_ms || 0),
            metadata: typeof row.metadata === "string" ? safeMetadata(row.metadata) : row.metadata || {},
            user: row.user || String((typeof row.metadata === "object" && row.metadata?.user) || "System"),
          })).filter((row: Log) => Boolean(row.flow_name)).sort((a: Log, b: Log) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
          setLogs(rows as Log[]);
          setConnected(true);
          setApiError("");
        } else {
          setConnected(false);
          setApiError(`ไม่สามารถอ่านข้อมูลได้ (${r.status})`);
        }
      } catch {
        setConnected(false);
        setApiError("ไม่สามารถเชื่อมต่อ API บันทึกการใช้งาน");
      } finally {
        setLoading(false);
      }
    };
    poll(); const timer = setInterval(poll, 5000); return () => clearInterval(timer);
  }, [paused]);

  const filtered = useMemo(() => {
    const hours = range === "Last 24 hours" ? 24 : range === "Last 7 days" ? 168 : range === "Last 30 days" ? 720 : Infinity;
    const cutoff = Date.now() - hours * 3600000;
    return logs.filter(l => (hours === Infinity || new Date(l.timestamp).getTime() >= cutoff) &&
      `${l.flow_name} ${l.file_name} ${l.user} ${l.user_input} ${l.bot_output}`.toLowerCase().includes(search.toLowerCase()) &&
      (flowFilter === "All workflows" || l.flow_name === flowFilter) &&
      (statusFilter === "All status" || l.status === statusFilter));
  }, [logs, range, search, flowFilter, statusFilter]);
  const stats = useMemo(() => {
    const errors = filtered.filter(l => l.status === "ERROR").length;
    return { errors, success: filtered.length ? ((filtered.length-errors)/filtered.length*100).toFixed(1) : "0.0",
      avg: filtered.length ? Math.round(filtered.reduce((a,b)=>a+b.duration_ms,0)/filtered.length) : 0,
      users: new Set(filtered.map(l=>l.user).filter(u=>u && u!=="System")).size };
  }, [filtered]);

  const notify = (message: string) => { setToast(message); setTimeout(() => setToast(""), 2400); };
  const exportExcel = () => {
    const columns: (keyof Log)[] = ["timestamp", "flow_name", "system_type", "file_name", "user_input", "bot_output", "wrong_count", "duration_ms", "status", "model", "metadata"];
    const escape = (v: unknown) => `"${String(typeof v === "object" ? JSON.stringify(v) : v ?? "").replaceAll('"', '""')}"`;
    const csv = "\uFEFF" + [columns.join(","), ...filtered.map(row => columns.map(c => escape(row[c])).join(","))].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `hoohoo-logs-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(link.href);
    setExportOpen(false); notify("Excel-compatible report downloaded");
  };
  const exportPdf = () => { setExportOpen(false); notify("Opening PDF print view"); setTimeout(() => window.print(), 150); };
  const pageTitle = page === "Overview" ? "ภาพรวมการดำเนินงาน" : pageLabels[page];

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand" aria-label="HOO HOO AI Proofread">
          <div className="brand-owl"><img src="/dashboard/hoo-logo-robot.png" alt="" /></div>
          <div className="brand-copy">
            <div className="brand-title-row">
              <strong>HOO HOO</strong>
              <button
                className={`brand-live ${paused ? "paused" : ""}`}
                onClick={() => setPaused(!paused)}
                aria-label={paused ? "เริ่มอัปเดตข้อมูลแบบสด" : "หยุดการอัปเดตข้อมูลแบบสด"}
              ><i />{paused ? "พัก" : "สด"}</button>
            </div>
            <small>AI Proofread</small>
          </div>
        </div>
        <nav>
          <small>เมนูหลัก</small>
          {nav.map(([name, label, icon]) => <button key={name} onClick={() => setPage(name)} className={page === name ? "active" : ""}><i>{icon}</i>{label}{name === "Errors" && <b>{stats.errors}</b>}</button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="health-dot"><i /> {connected ? "เชื่อมต่อข้อมูลสถิติแล้ว" : "ยังเชื่อมต่อข้อมูลไม่ได้"}</div>
          <button className="profile"><span>PP</span><span><b>HOO HOO</b><em>สถิติการใช้งาน</em></span><i>···</i></button>
        </div>
      </aside>

      <section className="main">
        <header>
          <div className="mobile-brand">HOO HOO</div>
          <div className="search"><span>⌕</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="ค้นหาไฟล์ เวิร์กโฟลว์ หรือผู้ใช้งาน…" /><kbd>⌘ K</kbd></div>
        </header>
        <div className="content">
          <div className="page-head">
            <div><div className="eyebrow">การวิเคราะห์ / {pageLabels[page]}</div><h1>{pageTitle}</h1><p>{page === "Overview" ? "ติดตามคุณภาพ OCR การใช้งาน AI และสถานะระบบแบบเรียลไทม์" : pageDescriptions[page]}</p></div>
            <div className="page-actions">
              <label className="select-button">◷<select aria-label="ช่วงเวลา" value={range} onChange={e => setRange(e.target.value)}><option value="All time">ข้อมูลทั้งหมด</option><option value="Last 24 hours">24 ชั่วโมงล่าสุด</option><option value="Last 7 days">7 วันล่าสุด</option><option value="Last 30 days">30 วันล่าสุด</option></select></label>
              <div className="export-wrap"><button onClick={() => setExportOpen(!exportOpen)} className="primary-button">⇩ ส่งออกรายงาน</button>{exportOpen && <div className="export-menu"><button onClick={exportPdf}><b>PDF</b><span>รายงานผู้บริหารพร้อมพิมพ์</span></button><button onClick={exportExcel}><b>Excel / CSV</b><span>ข้อมูลบันทึกตามตัวกรอง</span></button></div>}</div>
            </div>
          </div>

          <div className="filter-bar"><span>ตัวกรอง</span><select value={flowFilter} onChange={e => setFlowFilter(e.target.value)}><option value="All workflows">ทุกโหมดและแชท</option>{modeNames.map(name=><option key={name} value={name}>{displayFlowName(name)}</option>)}</select><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="All status">ทุกสถานะ</option><option value="SUCCESS">สำเร็จ</option><option value="ERROR">ผิดพลาด</option></select><b>{filtered.length} รายการ</b>{(flowFilter !== "All workflows" || statusFilter !== "All status" || search) && <button onClick={() => { setFlowFilter("All workflows"); setStatusFilter("All status"); setSearch(""); }}>ล้างตัวกรอง ×</button>}</div>
          {loading && <div className="data-state">กำลังโหลดข้อมูลจาก บันทึกการใช้งาน…</div>}
          {!loading && apiError && <div className="data-state error">● {apiError} — กำลังลองใหม่อัตโนมัติทุก 5 วินาที</div>}
          {page === "Overview" && <Overview logs={filtered} stats={stats} connected={connected} paused={paused} setPaused={setPaused} notify={notify} onSelect={setSelectedLog} onNavigate={setPage} />}
          {page === "Activity" && <Activity logs={filtered} paused={paused} setPaused={setPaused} onSelect={setSelectedLog} />}
          {page === "Performance" && <Performance logs={filtered} />}
          {page === "Errors" && <Errors logs={filtered.filter(l => l.status === "ERROR")} onSelect={setSelectedLog} />}
          {page === "Reports" && <Reports logs={filtered} exportCsv={exportExcel} exportPdf={exportPdf} />}
          {page === "Settings" && <Settings connected={connected} paused={paused} setPaused={setPaused} />}
        </div>
      </section>
      {toast && <div className="toast"><i>✓</i>{toast}</div>}
      {selectedLog && <LogDetail log={selectedLog} onClose={() => setSelectedLog(null)} />}
    </main>
  );
}

const pageDescriptions: Record<string, string> = {
  Activity: "ตรวจสอบการทำงานของทุกเวิร์กโฟลว์ทันทีที่เกิดขึ้น",
  Performance: "วิเคราะห์ความเร็ว ปริมาณงาน และประสิทธิภาพของโมเดล",
  Errors: "ตรวจสอบข้อผิดพลาดและแก้ไขปัญหาด้านคุณภาพ",
  Reports: "สร้างและกำหนดเวลารายงานวิเคราะห์สำหรับองค์กร",
  Settings: "ตั้งค่าการเชื่อมต่อข้อมูล การแจ้งเตือน และพื้นที่ทำงาน",
};

const pageLabels: Record<string, string> = {
  Overview: "ภาพรวม",
  Activity: "กิจกรรม",
  Performance: "ประสิทธิภาพ",
  Errors: "ข้อผิดพลาด",
  Reports: "รายงาน",
  Settings: "ตั้งค่า",
};

function Overview({ logs, stats, connected, paused, setPaused, notify, onSelect, onNavigate }: { logs: Log[]; stats: { errors: number; success: string; avg: number; users: number }; connected: boolean; paused: boolean; setPaused: (v: boolean) => void; notify: (s: string) => void; onSelect: (l: Log) => void; onNavigate: (page: string) => void }) {
  const totalFiles = logs.filter(l => l.flow_name !== "HOO HOO Chat").length;
  const aiCalls = logs.filter(l => /AI|LLM/i.test(`${l.system_type} ${l.model}`)).length;
  const hourlyTrend = Array.from({ length: 12 }, (_, index) => {
    const now = Date.now();
    const end = now - (11 - index) * 60 * 60 * 1000;
    const start = end - 60 * 60 * 1000;
    return logs.filter(l => {
      const time = new Date(l.timestamp).getTime();
      return time >= start && time < end;
    }).length;
  });
  const flowColors = ["#12e1d9", "#0b8f9b", "#075d69", "#4c8397", "#14333c"];
  const flowCounts = Array.from(logs.reduce((map, log) => map.set(displayFlowName(log.flow_name), (map.get(displayFlowName(log.flow_name)) || 0) + 1), new Map<string, number>()))
    .sort((a, b) => b[1] - a[1]);
  let flowCursor = 0;
  const donutStops = flowCounts.map(([, count], index) => {
    const start = flowCursor;
    flowCursor += logs.length ? count / logs.length * 100 : 0;
    return `${flowColors[index % flowColors.length]} ${start}% ${flowCursor}%`;
  }).join(", ");
  const pagesProcessed = logs.reduce((sum, log) => sum + Number(log.metadata.pages || log.metadata.page_count || 0), 0);
  const confidenceRows = logs.flatMap(log => {
    const raw = log.metadata.confidence;
    if (raw === null || raw === undefined || raw === '') return [];
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 && value <= 1 ? [value] : [];
  });
  const avgConfidence = confidenceRows.length ? confidenceRows.reduce((a, b) => a + b, 0) / confidenceRows.length * 100 : 0;
  const kpis = [
    ["งานตรวจทั้งหมด", totalFiles.toLocaleString(), "จากข้อมูลล่าสุด", "↑", hourlyTrend],
    ["ข้อผิดพลาดทั้งหมด", String(stats.errors), "จากข้อมูลล่าสุด", "!", hourlyTrend],
    ["การเรียกใช้ AI", aiCalls.toLocaleString(), "จากข้อมูลล่าสุด", "✦", hourlyTrend],
    ["อัตราความสำเร็จ", `${stats.success}%`, "จากข้อมูลล่าสุด", "✓", hourlyTrend],
    ["เวลาตอบสนองเฉลี่ย", `${(stats.avg / 1000).toFixed(1)} วินาที`, "จากข้อมูลล่าสุด", "◷", hourlyTrend],
    ["ผู้ใช้งานประจำ", String(stats.users), "จากข้อมูลล่าสุด", "♙", hourlyTrend],
  ];
  const topDocs = [...logs].sort((a, b) => b.wrong_count - a.wrong_count).slice(0, 4);
  return <>
    <section className="kpi-grid">{kpis.map(([label, value, delta, icon, values], i) => <article className="kpi" key={label as string}><div className={`kpi-icon c${i}`}>{icon as string}</div><div className="kpi-label">{label as string}<span>ⓘ</span></div><div className="kpi-value">{value as string}</div><div className={`delta ${i === 1 || i === 4 ? "good" : ""}`}>{delta as string} <span>ตามตัวกรอง</span></div><Spark values={values as number[]} /></article>)}</section>

    <section className="row wide-left">
      <article className="panel usage"><PanelHead title="แนวโน้มการใช้งาน" sub="จำนวนไฟล์ที่ประมวลผลจากทุกเวิร์กโฟลว์" action="12 ชั่วโมงล่าสุด" /><div className="chart-summary"><b>{hourlyTrend.reduce((a,b)=>a+b,0).toLocaleString()}</b><span>รายการใน 12 ชั่วโมงล่าสุด</span></div><LineCanvas area values={hourlyTrend} /><div className="axis"><span>−12 ชม.</span><span>−9 ชม.</span><span>−6 ชม.</span><span>−3 ชม.</span><span>ขณะนี้</span></div></article>
      <article className="panel distribution"><PanelHead title="สัดส่วนการใช้งานแต่ละโหมด" sub="3 โหมดตรวจงาน และ HOO HOO Chat" action="ข้อมูลล่าสุด" /><div className="donut-wrap"><div className="donut" style={donutStops ? { background: `conic-gradient(${donutStops})` } : undefined}><div><b>{logs.length.toLocaleString()}</b><span>ครั้งทั้งหมด</span></div></div><ul>{flowCounts.length ? flowCounts.map(([name, count], index) => <li key={name}><i style={{ background: flowColors[index % flowColors.length] }} /><span>{name}</span><b>{logs.length ? Math.round(count / logs.length * 100) : 0}%</b></li>) : <li><span>ยังไม่มีข้อมูล</span><b>0%</b></li>}</ul></div></article>
    </section>

    <section className="row equal">
      <article className="panel live-panel"><PanelHead title="กิจกรรมสด" sub="บันทึกใหม่จากการใช้งานเว็บ HOO HOO" live={!paused && connected} action={paused ? "เล่นต่อ" : "หยุดชั่วคราว"} onAction={() => setPaused(!paused)} /><div className="activity-list">{logs.slice(0, 5).map((l) => <button className="activity-item" key={l.id} onClick={() => onSelect(l)}><div className={`flow-symbol flow-${l.flow_name.toLowerCase().replaceAll(" ", "-")}`}>{l.flow_name === "HOO HOO Chat" ? "✦" : "T"}</div><div className="activity-main"><div><b>{displayFlowName(l.flow_name)}</b><StatusPill status={l.status} /></div><span>{l.file_name}</span></div><div className="activity-time"><b>{new Date(l.timestamp).toLocaleString("th-TH")}</b><span>{(l.duration_ms / 1000).toFixed(1)} วินาที</span></div></button>)}</div><button className="text-button" onClick={() => onNavigate("Activity")}>ดูกิจกรรมทั้งหมด →</button></article>
      <article className="panel top-docs"><PanelHead title="เอกสารที่พบปัญหาสูงสุด" sub="เรียงตามจำนวนความแตกต่าง" action="ดูทั้งหมด ↗" onAction={() => onNavigate("Activity")} /><div className="doc-table"><div className="tr th"><span>เอกสาร</span><span>เวิร์กโฟลว์</span><span>ปัญหา</span><span>สถานะ</span></div>{topDocs.map((l, i) => <div className="tr" key={l.id}><span><i className="file-icon">▤</i><span><b>{l.file_name}</b><small>{new Date(l.timestamp).toLocaleDateString("th-TH")}</small></span></span><span>{displayFlowName(l.flow_name)}</span><span className={l.wrong_count > 5 ? "issue-high" : ""}>{l.wrong_count}</span><span><StatusPill status={l.status} /></span></div>)}</div></article>
    </section>

    <section className="row thirds">
      <article className="panel ocr-stats"><PanelHead title="สถิติการอ่านข้อความ" sub="ข้อมูลที่ workflow บันทึกไว้" /><div className="gauge-row"><div className="gauge" role="img" aria-label={confidenceRows.length ? `ความมั่นใจเฉลี่ย ${avgConfidence.toFixed(1)}%` : 'ยังไม่มีข้อมูลความมั่นใจ'}><svg viewBox="0 0 120 120" aria-hidden="true"><circle className="gauge-track" cx="60" cy="60" r="50" />{confidenceRows.length > 0 && <circle className="gauge-value" cx="60" cy="60" r="50" pathLength="100" strokeDasharray={`${avgConfidence} 100`} transform="rotate(-90 60 60)" />}</svg><div><b>{confidenceRows.length ? `${avgConfidence.toFixed(1)}%` : "—"}</b><span>{confidenceRows.length ? 'ความมั่นใจ' : 'ยังไม่มีข้อมูล'}</span></div></div><div className="metric-stack"><span><small>หน้าที่ประมวลผล</small><b>{pagesProcessed ? pagesProcessed.toLocaleString() : "ไม่ได้บันทึก"}</b></span><span><small>จุดที่แนะนำให้แก้</small><b>{logs.reduce((n, l) => n + l.wrong_count, 0).toLocaleString()}</b></span><span><small>งานอ่านข้อความ</small><b>{logs.filter(l => /OCR/i.test(l.system_type)).length.toLocaleString()}</b></span></div></div></article>
      <article className="panel error-center"><PanelHead title="งานที่ไม่สำเร็จ" sub="ข้อมูลล่าสุด" action="ดูงานไม่สำเร็จ" onAction={() => onNavigate("Errors")} /><div className="error-big"><div><b>{stats.errors}</b><span>งานไม่สำเร็จ</span></div><span>{logs.length} executions</span></div><div className="bar-list">{flowCounts.slice(0, 4).map(([name, count]) => <div key={name}><span>{name}<b>{count}</b></span><i><em style={{ width: `${logs.length ? count / logs.length * 100 : 0}%` }} /></i></div>)}</div></article>
      <article className="panel system-health"><PanelHead title="สถานะการเชื่อมข้อมูล" sub="สถานะการเชื่อมต่อจริง" action={connected ? "Live" : "Offline"} /><div className="score"><div className="score-ring">{connected ? "LIVE" : "OFF"}</div><div><b>{connected ? "เชื่อมต่อบันทึกการใช้งานแล้ว" : "ยังเชื่อมต่อไม่ได้"}</b><span>ตรวจสอบทุก 5 วินาที</span></div></div>{[["API บันทึกการใช้งาน", connected ? "Operational" : "Unavailable"], ["Data Table", connected ? "Connected" : "Unknown"]].map(r => <div className="service" key={r[0]}><i /><span><b>{r[0]}</b><small>{r[1]}</small></span><em>{connected ? "✓" : "!"}</em></div>)}</article>
    </section>

    <section className="row summary-row">
      <article className="panel ai-summary"><div className="summary-icon">✦</div><div><div className="summary-title"><b>สรุปผลการทำงาน</b><span>ตามตัวกรองที่เลือก</span></div><p>{executiveSummary(logs)}</p><div className="insights"><span>↗ {logs.length} executions analyzed</span><span>✓ {logs.filter(l => l.status === "SUCCESS").length} successful</span><span>! {logs.reduce((n, l) => n + l.wrong_count, 0)} quality issues</span></div></div><button aria-label="More">···</button></article>
      <article className="panel notifications"><PanelHead title="การแจ้งเตือน" sub="จากผลการทำงานที่บันทึกไว้" /><div className="notice"><i>{stats.errors ? "!" : "✓"}</i><div><b>{stats.errors ? `พบงานไม่สำเร็จ ${stats.errors} รายการ` : "ไม่พบงานไม่สำเร็จในช่วงที่เลือก"}</b><span>{connected ? "เชื่อมต่อข้อมูลสถิติแล้ว สถานะนี้ไม่ได้ยืนยันว่าบริการ OCR กำลังรัน" : "ยังอ่านข้อมูลสถิติไม่ได้"}</span></div></div></article>
    </section>
  </>;
}

function PanelHead({ title, sub, action, live, onAction }: { title: string; sub: string; action?: string; live?: boolean; onAction?: () => void }) {
  return <div className="panel-head"><div><h2>{title}{live && <span className="live-label"><i />LIVE</span>}</h2><p>{sub}</p></div>{action && (onAction ? <button onClick={onAction}>{action}</button> : <span>{action}</span>)}</div>;
}

function Activity({ logs, paused, setPaused, onSelect }: { logs: Log[]; paused: boolean; setPaused: (v: boolean) => void; onSelect: (l: Log) => void }) {
  return <section className="panel full-page"><PanelHead title="รายการทำงาน" sub={`${logs.length} รายการ · คลิกที่รายการเพื่อดูรายละเอียด`} live={!paused} action={paused ? "Resume stream" : "Pause stream"} onAction={() => setPaused(!paused)} /><div className="data-table"><div className="data-row head"><span>เวลา</span><span>เวิร์กโฟลว์</span><span>ไฟล์</span><span>ผู้ใช้</span><span>ระยะเวลา</span><span>สถานะ</span></div>{logs.map(l => <button className="data-row" key={l.id} onClick={() => onSelect(l)}><span>{new Date(l.timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span><span><i className="mini-flow">✦</i>{displayFlowName(l.flow_name)}</span><span>{l.file_name}</span><span>{l.user}</span><span>{(l.duration_ms / 1000).toFixed(2)}s</span><span><StatusPill status={l.status} /></span></button>)}</div></section>;
}

function executiveSummary(logs: Log[]) {
  if (!logs.length) return "ไม่พบรายการในช่วงเวลาหรือตัวกรองนี้ ลองเลือกข้อมูลทั้งหมดหรือล้างคำค้น";
  const errors = logs.filter(l => l.status === "ERROR");
  const worst = [...logs].sort((a, b) => b.wrong_count - a.wrong_count)[0];
  const avg = Math.round(logs.reduce((n, l) => n + l.duration_ms, 0) / logs.length);
  return `มีงานทั้งหมด ${logs.length} รายการ สำเร็จ ${logs.length-errors.length} รายการ ไม่สำเร็จ ${errors.length} รายการ เวลาเฉลี่ยตามที่บันทึกไว้ ${(avg/1000).toFixed(1)} วินาที${worst?.wrong_count ? ` ไฟล์ ${worst.file_name || "ไม่ระบุชื่อ"} มีจุดแนะนำให้แก้มากที่สุด ${worst.wrong_count} จุด` : ""} สถิตินี้แสดงประวัติที่บันทึกไว้ ไม่ใช่การตรวจความถูกต้องของ OCR ใหม่`;
}

type PrivateDetail={previews?:{slot:number;width:number;height:number;label:string;url:string}[];file_name:string;user_input:string;bot_output:string;corrections:{wrong:string;correct:string;context:string}[]};
function LogDetail({ log, onClose }: { log: Log; onClose: () => void }) {
  const [data,setData]=useState<PrivateDetail|null>(null),[review,setReview]=useState('unreviewed'),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  useEffect(()=>{let active=true;fetch('/api/admin/details/'+encodeURIComponent(log.id),{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error(r.status===401?'session หมดอายุ กรุณาเข้าสู่ระบบใหม่':'อ่านรายละเอียดไม่ได้');return r.json();}).then(d=>{if(active){setData(d.details);setReview(d.review);}}).catch(e=>active&&setError(e.message)).finally(()=>active&&setLoading(false));return()=>{active=false;};},[log.id]);
  const saveReview=async(value:string)=>{setError('');try{const r=await fetch('/api/admin/details/'+encodeURIComponent(log.id)+'/review',{method:'POST',headers:adminHeaders,body:JSON.stringify({review:value})});if(!r.ok)throw Error('บันทึกการตรวจทานไม่สำเร็จ');setReview(value);}catch(e){setError((e as Error).message);}};
  const chat=log.system_type==='CHAT';
  const coverage=data?.bot_output?.match(/AI ตรวจได้ชัด\s*(\d+)\s*จาก\s*(\d+)\s*บรรทัด/);
  const partial=Boolean(coverage&&Number(coverage[1])<Number(coverage[2]));
  return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><section className="detail-modal" role="dialog" aria-modal="true" aria-label="รายละเอียดผลการทำงาน"><div className="detail-head"><h2>{displayFlowName(log.flow_name)}</h2><button onClick={onClose} aria-label="ปิด">×</button></div><div className="detail-status"><StatusPill status={log.status}/><span>{new Date(log.timestamp).toLocaleString('th-TH')}</span><span>{(log.duration_ms/1000).toFixed(2)} วินาที</span></div><p>สถานะสำเร็จหมายถึงประมวลผลเสร็จ ยังไม่ได้ยืนยันว่าเนื้อหาถูกต้อง</p>{loading?<p>กำลังอ่านรายละเอียด…</p>:!data?<p>รายการนี้ไม่มีเนื้อหาย้อนหลัง ระบบเดิมเก็บเฉพาะสถิติ รายละเอียดจะมีในงานใหม่หลังตั้งค่าผู้ดูแลแล้ว</p>:<><div className="detail-copy">{!chat&&partial&&<p role="alert" className="review-correction"><b>ตรวจไม่ครบ — ตรวจได้ {coverage![1]} จาก {coverage![2]} บรรทัด</b><br/>รายการคำแก้แสดงเฉพาะส่วนที่ตรวจสำเร็จ ยังสรุปว่าเอกสารถูกทั้งหมดไม่ได้ กรุณาส่งตรวจใหม่</p>}{data.file_name&&<><h3>ไฟล์</h3><p>{data.file_name}</p></>}{!chat&&<section className="history-previews"><h3>ภาพตัวอย่างขนาดเล็ก</h3><small>เก็บภาพย่อ 90 วัน แล้วลบอัตโนมัติ โดยเก็บผลตรวจและสถิติไว้</small>{data.previews?.length?<div>{data.previews.map(p=><figure key={p.slot}><a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={p.label} width={p.width} height={p.height} loading="lazy" /></a><figcaption>{p.label} · คลิกเพื่อดูภาพย่อ</figcaption></figure>)}</div>:<p>ไม่มีภาพย่อสำหรับรายการนี้ อาจไม่ได้บันทึกภาพไว้ หรือภาพมีอายุเกิน 90 วัน</p>}</section>}{chat?<><h3>คำถาม</h3><p>{data.user_input||'ไม่ได้บันทึก'}</p><h3>คำตอบแชท</h3><p>{data.bot_output||'ไม่มีคำตอบ'}</p></>:<><h3>{log.flow_name.includes('เปรียบเทียบ')?'ความต่างที่พบ':'คำแนะนำที่ตรวจพบ'} ({data.corrections.length})</h3>{data.corrections.map((c,i)=><article className="review-correction" key={i}><b>{c.wrong} → {c.correct}</b>{c.context&&<p>{c.context}</p>}</article>)}{!data.corrections.length&&<p>{partial?'ยังไม่มีคำแก้จากส่วนที่ตรวจสำเร็จ ไม่ได้หมายความว่าไม่พบคำผิดทั้งเอกสาร':log.status==='ERROR'?'งานนี้ตรวจไม่สำเร็จ และไม่มีรายการคำแก้ที่บันทึกไว้':'ไม่มีรายการคำแก้ที่บันทึกไว้ โปรดอ่านผลสรุปด้านล่าง'}</p>}<details open={partial||log.status==='ERROR'}><summary>ข้อความผลตรวจที่บันทึกไว้</summary><p>{data.bot_output||'ไม่มีข้อความผลตรวจ'}</p></details></>}</div><h3>ผลตรวจทานของผู้ดูแล</h3><select aria-label="ผลตรวจทาน" value={review} onChange={e=>void saveReview(e.target.value)}><option value="unreviewed">ยังไม่ได้ตรวจทาน</option><option value="correct">ตรวจแล้วถูกต้อง</option><option value="incorrect">พบคำตอบหรือคำแนะนำไม่ถูกต้อง</option></select></>}{error&&<p role="alert">{error}</p>}<div className="detail-actions"><button className="primary-button" onClick={onClose}>ปิดรายละเอียด</button></div></section></div>;
}

function Performance({ logs }: { logs: Log[] }) {
  const durations=logs.map(l=>l.duration_ms).filter(n=>Number.isFinite(n)&&n>0).sort((a,b)=>a-b);
  const percentile=(p:number)=>durations.length ? `${(durations[Math.ceil(durations.length*p)-1]/1000).toFixed(2)}s` : "ไม่มีข้อมูล";
  const groups=Array.from(new Set(logs.map(l=>l.flow_name))).map(name=>{const rows=logs.filter(l=>l.flow_name===name);return {name,count:rows.length,avg:rows.reduce((n,l)=>n+l.duration_ms,0)/rows.length};});
  const maximum=Math.max(...groups.map(g=>g.avg),1);
  return <><section className="mini-kpis">{[["P50 latency",percentile(.5)],["P95 latency",percentile(.95)],["P99 latency",percentile(.99)],["งานในตัวกรอง",String(logs.length)]].map(([label,value])=><article key={label}><span>{label}</span><b>{value}</b></article>)}</section><section className="row equal"><article className="panel tall"><PanelHead title="ระยะเวลาประมวลผล" sub="ระยะเวลาที่บันทึกไว้ของ 30 งานล่าสุด (มิลลิวินาที)" /><LineCanvas area values={logs.slice(0,30).reverse().map(l=>l.duration_ms)} /></article><article className="panel tall"><PanelHead title="เวลาเฉลี่ยแต่ละเวิร์กโฟลว์" sub="เวลาเฉลี่ยจากข้อมูลจริง" /><div className="horizontal-bars">{groups.map(g=><div key={g.name}><span>{g.name}<b>{(g.avg/1000).toFixed(2)}s · {g.count} งาน</b></span><i><em style={{width:`${g.avg/maximum*100}%`}} /></i></div>)}</div></article></section><section className="panel full-page"><PanelHead title="โมเดลที่บันทึกไว้" sub="ชื่อโมเดลจาก logs ไม่ใช่การตรวจสอบการติดตั้งปัจจุบัน" /><div className="model-grid">{Array.from(new Set(logs.map(l=>l.model).filter(Boolean))).map(model=>{const rows=logs.filter(l=>l.model===model);return <article key={model}><b>{model}</b><span>จำนวนงาน <em>{rows.length}</em></span><span>สำเร็จ <em>{(rows.filter(l=>l.status==="SUCCESS").length/rows.length*100).toFixed(1)}%</em></span></article>;})}</div></section></>;
}

function Errors({ logs, onSelect }: { logs: Log[]; onSelect: (l: Log) => void }) {
  return <section className="panel full-page"><PanelHead title="ข้อผิดพลาด" sub={`${logs.length} งานที่มีสถานะ ERROR ตามตัวกรอง`} /><div className="error-list-page">{!logs.length && <p>ไม่พบงานไม่สำเร็จในข้อมูลที่เลือก</p>}{logs.map(l=><article key={l.id}><div className="error-code">!</div><div><b>{l.file_name || displayFlowName(l.flow_name)}</b><p>{l.bot_output || String(l.metadata.code || "ไม่มีรายละเอียดข้อผิดพลาด")}</p><span>{new Date(l.timestamp).toLocaleString("th-TH")}</span></div><button onClick={()=>onSelect(l)}>ดูรายละเอียด</button></article>)}</div></section>;
}

function Reports({ logs, exportCsv, exportPdf }: { logs: Log[]; exportCsv: () => void; exportPdf: () => void }) {
  return <section className="report-hero panel"><div><span>รายงานจากข้อมูลจริง</span><h2>ส่งออกรายงาน {logs.length} รายการ</h2><p>ใช้ช่วงเวลา คำค้น และตัวกรองที่เลือกอยู่</p><button className="primary-button" onClick={exportCsv}>ดาวน์โหลด CSV สำหรับ Excel</button><button className="outline-button" onClick={exportPdf}>พิมพ์หรือบันทึก PDF</button></div></section>;
}

function Settings({ connected, paused, setPaused }: { connected: boolean; paused: boolean; setPaused: (v:boolean)=>void }) {
 return <section className="panel settings-main"><h2>การเชื่อมต่อข้อมูลสถิติ</h2><p>แดชบอร์ดอ่านข้อมูลผ่าน /api/logs ไม่เปลี่ยน workflow ตรวจเอกสาร</p><div className="connection-card"><div className="db-icon">▦</div><div><b>บันทึกการใช้งาน</b><span>ข้อมูลที่บันทึกไว้ใน n8n</span></div><StatusPill status={connected ? "SUCCESS" : "ERROR"} /></div><div className="setting-row"><div><b>อัปเดตข้อมูลทุก 5 วินาที</b><span>เปิดหรือพักการอ่านข้อมูลอัตโนมัติ</span></div><label className="switch"><input aria-label="อัปเดตข้อมูลอัตโนมัติ" type="checkbox" checked={!paused} onChange={e=>setPaused(!e.target.checked)} /><i /></label></div></section>;
}

const adminHeaders = {'Content-Type':'application/json','X-HooHoo-Admin':'1'};
export default function AdminDashboard() {
  const [state,setState]=useState<'loading'|'login'|'setup'|'ready'>('loading');
  const [error,setError]=useState('');
  useEffect(()=>{fetch('/api/admin/session',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(d=>setState(d.authenticated?'ready':d.configured?'login':'setup')).catch(()=>{setState('login');setError('เชื่อมต่อบริการผู้ดูแลไม่ได้');});},[]);
  const submit=async(e:React.FormEvent<HTMLFormElement>)=>{
    e.preventDefault();setError('');const form=new FormData(e.currentTarget);
    try {const r=await fetch('/api/admin/'+(state==='setup'?'setup':'login'),{method:'POST',headers:adminHeaders,body:JSON.stringify(Object.fromEntries(form))});const d=await r.json();if(!r.ok)throw Error(d.error||'เข้าสู่ระบบไม่ได้');history.replaceState(null,'',location.pathname);setState('ready');}catch(e){setError(e instanceof Error?e.message:'เชื่อมต่อไม่ได้');}
  };
  if(state==='ready')return <><button className="admin-logout" onClick={async()=>{await fetch('/api/admin/logout',{method:'POST',headers:adminHeaders});location.reload();}}>ออกจากระบบผู้ดูแล</button><Home /></>;
  return <main className="admin-login"><section className="panel"><div className="admin-login-logo"><img src="/dashboard/hoo-admin-logo.png" alt="HOO HOO" /></div><h1>{state==='setup'?'ตั้งค่าผู้ดูแล HOO HOO':'เข้าสู่ระบบผู้ดูแล'}</h1><p>รายละเอียดผลตรวจและบทสนทนาเปิดได้เฉพาะผู้ดูแลที่เข้าสู่ระบบ</p>{state==='loading'?<p>กำลังตรวจสอบสิทธิ์…</p>:<form onSubmit={submit}>{state==='setup'&&<><p>ใช้รหัสตั้งค่าจากเซิร์ฟเวอร์ครั้งเดียว แล้วตั้งรหัสผ่านของคุณ รายละเอียดงานใหม่จะเริ่มเก็บหลังตั้งค่าเสร็จ</p><label>รหัสตั้งค่าครั้งแรก<input name="token" type="password" required autoComplete="off" /></label></>}<label>ชื่อผู้ดูแล<input name="username" required maxLength={100} autoComplete="username" /></label><label>รหัสผ่าน<input name="password" type="password" minLength={state==='setup'?12:1} maxLength={256} required autoComplete={state==='setup'?'new-password':'current-password'} /></label>{error&&<p role="alert">{error}</p>}<button className="primary-button">{state==='setup'?'สร้างบัญชีผู้ดูแล':'เข้าสู่ระบบ'}</button></form>}</section></main>;
}
