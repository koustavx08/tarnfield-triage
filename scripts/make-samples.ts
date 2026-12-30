// Writes the sample submissions into /samples. The files are committed, so this only
// needs running when a sample changes: npm run samples
import { mkdirSync, writeFileSync, createWriteStream, existsSync } from "node:fs";
import { join } from "node:path";
// Data lives in sample-data.ts
import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";

import { type Loc, type Loss, type Sample, samples, usd } from "./sample-data";

const total = (l: Loc) => l[10] + l[11] + l[12];
const tiv = (s: Sample) => s.locs.reduce((a, l) => a + total(l), 0);

function pdf(path: string, draw: (d: PDFKit.PDFDocument) => void) {
  return new Promise<void>((done) => {
    const d = new PDFDocument({ size: "LETTER", margin: 54, info: { CreationDate: new Date("2026-12-28T12:00:00Z") } });
    const out = createWriteStream(path);
    out.on("finish", () => done());
    d.pipe(out); draw(d); d.end();
  });
}

function application(s: Sample) {
  return pdf(join("samples", s.key, "Application.pdf"), (d) => {
    const stated = s.app.total ?? tiv(s);
    if (s.app.style === "form") {
      d.rect(54, 54, 504, 30).fill("#e6e9ed").fillColor("#111").font("Helvetica-Bold").fontSize(13).text("COMMERCIAL INSURANCE APPLICATION", 64, 63);
      d.font("Helvetica").fontSize(9).text(`Producer: ${s.broker}`, 54, 94).text(`Contact: ${s.contact}, ${s.email}`);
      let y = 128;
      for (const [k, v] of [...s.app.rows, ["Total insured value", usd(stated)] as [string, string], ["Number of locations", String(s.locs.length)] as [string, string]]) {
        const h = Math.max(24, d.font("Helvetica").fontSize(10).heightOfString(v, { width: 320 }) + 12);
        d.rect(54, y, 170, h).stroke("#9aa3ad").rect(224, y, 334, h).stroke("#9aa3ad");
        d.fillColor("#444").font("Helvetica").fontSize(9).text(k, 60, y + 7, { width: 158 });
        d.fillColor("#111").fontSize(10).text(v, 231, y + 7, { width: 320 });
        y += h;
      }
      d.addPage().font("Helvetica-Bold").fontSize(11).text("PRIOR COVERAGE AND GENERAL QUESTIONS", 54, 54).moveDown();
      d.font("Helvetica").fontSize(10);
      for (const q of ["Any policy declined, cancelled or non-renewed in the last three years?  No", "Any bankruptcy or tax liens in the last five years?  No", "Any uncorrected fire code violations?  No", "Loss history: see attached loss runs."]) d.text(q).moveDown(0.6);
      if (s.app.notes) d.moveDown().fontSize(8).fillColor("#555").text(s.app.notes, { width: 480 });
      d.moveDown(3).fillColor("#111").fontSize(10).text("Signed: ______________________     Date: 12/18/2026");
    } else {
      d.font("Times-Bold").fontSize(16).text(s.broker).font("Times-Roman").fontSize(10).text("Submission summary and signed application").moveDown(1.5);
      d.fontSize(11);
      for (const [k, v] of [...s.app.rows, ["Total insured values", usd(stated)] as [string, string]]) d.font("Times-Bold").text(k + ": ", { continued: true }).font("Times-Roman").text(v).moveDown(0.5);
      d.moveDown().text("The applicant confirms that the statements above are true to the best of its knowledge. Prior policies: none cancelled for non-payment.").moveDown(2).text("Applicant signature on file, 12/17/2026.");
    }
  });
}

async function schedule(s: Sample) {
  const wb = new ExcelJS.Workbook(); wb.created = new Date("2026-12-28T12:00:00Z"); wb.modified = wb.created;
  const ws = wb.addWorksheet("Schedule");
  ws.addRow([`${s.insured} - Schedule of locations and values`]); ws.addRow([]);
  ws.addRow(["Loc", "Address", "City", "State", "ZIP", "Occupancy", "Construction", "Year built", "Roof year", "Sq ft", "Sprinklers", "Building", "Contents", "Business income", "Total"]);
  s.locs.forEach((l, i) => ws.addRow([i + 1, ...l.map((v) => (v === null ? "TBC" : v)), total(l)]));
  ws.addRow([]); ws.addRow(["", "", "", "", "", "", "", "", "", "", "Total", ...[10, 11, 12].map((c) => s.locs.reduce((a, l) => a + (l[c] as number), 0)), tiv(s)]);
  ws.getRow(3).font = { bold: true }; ws.columns.forEach((c) => (c.width = 18));
  await wb.xlsx.writeFile(join("samples", s.key, "Schedule of values.xlsx"));
}

function lossRows(l: Loss) {
  return l.claims.map((c) => [c[0], c[1], c[2], usd(c[3]), usd(c[4]), usd(c[3] + c[4]), c[5]]);
}

async function losses(s: Sample, l: Loss, dir = s.key) {
  const path = join("samples", dir, l.file);
  if (l.format === "xlsx") {
    const wb = new ExcelJS.Workbook(); wb.created = new Date("2026-12-28T12:00:00Z"); wb.modified = wb.created;
    const a = wb.addWorksheet("Premium"); a.addRow(["Carrier", l.carrier]); a.addRow(["Valued as of", l.valued]); a.addRow([]); a.addRow(["Policy year", "Premium"]); l.premiums.forEach((p) => a.addRow(p));
    const b = wb.addWorksheet("Claims"); b.addRow(["Date of loss", "Line", "Cause", "Paid", "Reserve", "Incurred", "Status"]);
    if (l.claims.length) l.claims.forEach((c) => b.addRow([c[0], c[1], c[2], c[3], c[4], c[3] + c[4], c[5]])); else b.addRow(["No claims reported 2022-2026"]);
    await wb.xlsx.writeFile(path); return;
  }
  if (l.format === "scan") {
    const png = join("samples", dir, "scan-source.png");
    writeFileSync(join("samples", dir, "scan-source.json"), JSON.stringify({ insured: s.insured, carrier: l.carrier, valued: l.valued, premiums: l.premiums.map((p) => [p[0], usd(p[1])]), claims: lossRows(l) }, null, 1));
    if (!existsSync(png)) { console.log(`run: python scripts/make-scan.py ${join("samples", dir)}  then run this again`); return; }
    await pdf(path, (d) => { d.image(png, 0, 0, { width: 612 }); }); return;
  }
  await pdf(path, (d) => {
    d.font("Helvetica-Bold").fontSize(13).text(`${l.carrier} - Loss Run Report`).font("Helvetica").fontSize(10).moveDown(0.4)
      .text(`Insured: ${s.insured}`).text(`Losses valued as of ${l.valued}`).moveDown();
    d.font("Helvetica-Bold").text("Policy year        Premium"); d.font("Helvetica");
    l.premiums.forEach((p) => d.text(`${p[0]}                 ${usd(p[1])}`));
    d.moveDown().font("Helvetica-Bold").text("Claims").font("Helvetica").fontSize(9).moveDown(0.3);
    let y = d.y; const x = [54, 116, 206, 372, 424, 474, 526], w = [60, 88, 162, 50, 48, 50, 40];
    for (const r of [["Date of loss", "Line", "Cause", "Paid", "Reserve", "Incurred", "Status"], ...lossRows(l)]) { r.forEach((c, i) => d.text(c, x[i], y, { width: w[i] })); y += 28; }
    if (!l.claims.length) d.text("No claims reported.", 54, y);
  });
}

async function main() {
  for (const s of samples) {
    mkdirSync(join("samples", s.key), { recursive: true });
    await application(s); await schedule(s); await losses(s, s.loss);
    const files = ["Application.pdf", "Schedule of values.xlsx", s.loss.file];
    writeFileSync(join("samples", s.key, "submission.json"), JSON.stringify({ key: s.key, broker: s.broker, contact: s.contact, email: s.email, insured: s.insured, subject: s.subject, body: s.body, files }, null, 2));
    const prem = s.loss.premiums.reduce((a, p) => a + p[1], 0), inc = s.loss.claims.reduce((a, c) => a + c[3] + c[4], 0);
    console.log(s.key.padEnd(18), "TIV", usd(tiv(s)).padStart(12), "loss ratio", ((inc / prem) * 100).toFixed(1) + "%");
  }
  // The broker's answer to our questions about Northgate.
  const n = samples.find((s) => s.key === "northgate")!;
  mkdirSync("samples/northgate/reply", { recursive: true });
  const file = "Updated loss runs - five years.pdf";
  await losses(n, { ...n.loss, file, valued: "12/18/2026", premiums: [["2022", 92000], ["2023", 96500], ...n.loss.premiums], claims: [...n.loss.claims, ["07/19/2022", "General liability", "Truck driver injured at dock", 22300, 0, "Closed"]] }, "northgate/reply");
  writeFileSync("samples/northgate/reply/reply.json", JSON.stringify({ body: `Hi,

Answers to your questions on Northgate Cold Storage:

1. The Moorhead building at 900 Center Avenue is 71,000 square feet.
2. Five years of loss runs are attached, valued December 18, 2026.
3. Both ammonia systems are inspected every year. The last inspection was September 2026, with no open recommendations.

Thanks,
Marcus Webb
Lakeline Risk Partners`, files: [file] }, null, 2));
}
main();
