/** A small PDF with one line of text after another. No extra package is needed. */
export function textPdf(title: string, lines: string[]): Buffer {
  const safe = (text: string) => text.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?');
  const body = [`BT /F1 16 Tf 50 780 Td (${safe(title)}) Tj`, ...lines.flatMap((line, i) => [`0 -${i === 0 ? 28 : 16} Td (${safe(line)}) Tj`]), 'ET'].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let offset = 9;
  const parts = ['%PDF-1.4\n'];
  const starts = objects.map((object, i) => {
    const chunk = `${i + 1} 0 obj\n${object}\nendobj\n`;
    const start = offset;
    offset += Buffer.byteLength(chunk);
    parts.push(chunk);
    return start;
  });
  const xref = `xref\n0 6\n0000000000 65535 f \n${starts.map((start) => `${String(start).padStart(10, '0')} 00000 n `).join('\n')}\n`;
  parts.push(xref, `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`);
  return Buffer.from(parts.join(''));
}

export interface LongCodingRow {
  modelId: string;
  isRight: boolean;
  seconds: number;
  at: string;
}

/** The analytics of the long coding session, as a PDF the user can download. */
export function longCodingPdf(rows: LongCodingRow[], when = new Date()): Buffer {
  const lines = [
    `Written ${when.toISOString().slice(0, 16).replace('T', ' ')}`,
    'Each model used the Agents section to build a Pac-Man web app.',
    'A program checked TypeScript, Three.js, a server, and the unit tests.',
    '',
    ...(rows.length === 0 ? ['No model has finished this long coding session yet.'] : rows.map((row) =>
      `${row.modelId}: ${row.isRight ? 'right' : 'wrong'}, ${Math.round(row.seconds / 60)} min, ${row.at.slice(0, 16).replace('T', ' ')}`)),
  ];
  return textPdf('Long coding session', lines);
}
