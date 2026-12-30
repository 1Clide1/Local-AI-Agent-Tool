import type { AnalyticsReport } from '../shared/analytics.js';

const safe = (text: string) => text.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?');

/** A small PDF writer with text and bars. No extra package is needed. */
class Pdf {
  private readonly pages: string[][] = [[]];
  private y = 750;

  title(text: string): void {
    this.pages[0]?.push(`BT /F1 16 Tf 50 ${this.y} Td (${safe(text)}) Tj ET`);
    this.y -= 24;
  }

  line(text: string, size = 10): void {
    this.need(16);
    this.pages.at(-1)?.push(`BT /F1 ${size} Tf 50 ${this.y} Td (${safe(text)}) Tj ET`);
    this.y -= size + 4;
  }

  gap(px = 10): void {
    this.y -= px;
  }

  /** Horizontal bars. The longest value fills the width. */
  bars(title: string, rows: { label: string; value: number; note: string; tone: 'good' | 'bad' | 'plain' }[]): void {
    this.need(28 + rows.length * 22);
    this.line(title, 12);
    const most = Math.max(1, ...rows.map(({ value }) => value));
    for (const row of rows) {
      this.need(22);
      const width = Math.max(2, Math.round((row.value / most) * 280));
      const color = row.tone === 'good' ? '0.18 0.55 0.32' : row.tone === 'bad' ? '0.72 0.22 0.22' : '0.25 0.40 0.70';
      this.pages.at(-1)?.push(`${color} rg 50 ${this.y - 4} ${width} 12 re f`);
      this.pages.at(-1)?.push(`BT /F1 9 Tf 340 ${this.y} Td (${safe(`${row.label}  ${row.note}`)}) Tj ET`);
      this.y -= 20;
    }
    this.gap(8);
  }

  toBuffer(): Buffer {
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [${this.pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${this.pages.length} >>`,
    ];
    for (const [i, lines] of this.pages.entries()) {
      const body = lines.join('\n');
      const page = 3 + i * 2;
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${page + 1} 0 R /Resources << /Font << /F1 ${3 + this.pages.length * 2} 0 R >> >> >>`);
      objects.push(`<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`);
    }
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    let offset = 9;
    const parts = ['%PDF-1.4\n'];
    const starts = objects.map((object, i) => {
      const chunk = `${i + 1} 0 obj\n${object}\nendobj\n`;
      const start = offset;
      offset += Buffer.byteLength(chunk);
      parts.push(chunk);
      return start;
    });
    const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((start) => `${String(start).padStart(10, '0')} 00000 n `).join('\n')}\n`;
    parts.push(xref, `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`);
    return Buffer.from(parts.join(''));
  }

  private need(px: number): void {
    if (this.y - px >= 40) return;
    this.pages.push([]);
    this.y = 750;
  }
}

/** A small PDF with one line of text after another. Kept for the older tests. */
export function textPdf(title: string, lines: string[]): Buffer {
  const pdf = new Pdf();
  pdf.title(title);
  for (const line of lines) pdf.line(line);
  return pdf.toBuffer();
}

export interface LongCodingRow {
  modelId: string;
  isRight: boolean;
  seconds: number;
  at: string;
}

const minutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));

/** The analytics of the long coding session, with bars for time and result. */
export function longCodingPdf(rows: LongCodingRow[], when = new Date()): Buffer {
  const pdf = new Pdf();
  pdf.title('Long coding session');
  pdf.line(`Written ${when.toISOString().slice(0, 16).replace('T', ' ')}`);
  pdf.line('Each model used the Agents section to build a Pac-Man web app.');
  pdf.line('A program checked TypeScript, Three.js, a server, and the unit tests.');
  pdf.gap();
  if (rows.length === 0) {
    pdf.line('No model has finished this long coding session yet.');
    return pdf.toBuffer();
  }
  const right = rows.filter((row) => row.isRight).length;
  pdf.bars('How many models finished the job', [
    { label: 'Right', value: right, note: `${right} of ${rows.length}`, tone: 'good' },
    { label: 'Wrong', value: rows.length - right, note: `${rows.length - right} of ${rows.length}`, tone: 'bad' },
  ]);
  pdf.bars('Time of each model, in minutes', rows.map((row) => ({
    label: row.modelId.slice(0, 28),
    value: minutes(row.seconds),
    note: `${minutes(row.seconds)} min, ${row.isRight ? 'right' : 'wrong'}`,
    tone: row.isRight ? 'good' : 'bad',
  })));
  for (const row of rows) pdf.line(`${row.modelId}: ${row.isRight ? 'right' : 'wrong'}, ${minutes(row.seconds)} min, ${row.at.slice(0, 16).replace('T', ' ')}`);
  return pdf.toBuffer();
}

/** The analytics of this computer, with the same kinds of bars as the page. */
export function analyticsPdf(report: AnalyticsReport, when = new Date()): Buffer {
  const pdf = new Pdf();
  pdf.title('Analytics');
  pdf.line(`Written ${when.toISOString().slice(0, 16).replace('T', ' ')}`);
  pdf.gap();
  const requests = report.days.reduce((sum, day) => sum + day.requests, 0);
  pdf.line(`Requests: ${requests}`);
  if (report.models.length > 0) {
    pdf.bars('Tokens written by each model', report.models.map((row) => ({
      label: row.modelId.slice(0, 28),
      value: row.tokensWritten,
      note: `${row.tokensWritten} written, ${row.requests} requests`,
      tone: 'plain',
    })));
  }
  if (report.days.length > 0) {
    pdf.bars('Requests of each day', report.days.map((row) => ({
      label: `${row.day} ${row.section}`,
      value: row.requests,
      note: `${row.requests} requests`,
      tone: row.section === 'agents' ? 'plain' : 'good',
    })));
  }
  if (report.loads.length > 0) {
    pdf.bars('Where each model was loaded, in GB', report.loads.slice(0, 8).map((row) => ({
      label: row.modelId.slice(0, 28),
      value: (row.cardGb ?? 0) + row.ramGb + row.ssdGb,
      note: `${((row.cardGb ?? 0) + row.ramGb + row.ssdGb).toFixed(1)} GB`,
      tone: 'plain',
    })));
  }
  pdf.gap();
  pdf.line('Long coding session', 12);
  if (report.longCoding.length === 0) pdf.line('No model has finished this long coding session yet.');
  else {
    const right = report.longCoding.filter((row) => row.isRight).length;
    pdf.bars('Long coding results', [
      { label: 'Right', value: right, note: `${right} of ${report.longCoding.length}`, tone: 'good' },
      { label: 'Wrong', value: report.longCoding.length - right, note: `${report.longCoding.length - right} of ${report.longCoding.length}`, tone: 'bad' },
    ]);
    pdf.bars('Long coding time, in minutes', report.longCoding.map((row) => ({
      label: row.modelId.slice(0, 28),
      value: minutes(row.seconds),
      note: `${minutes(row.seconds)} min, ${row.isRight ? 'right' : 'wrong'}`,
      tone: row.isRight ? 'good' : 'bad',
    })));
  }
  return pdf.toBuffer();
}
