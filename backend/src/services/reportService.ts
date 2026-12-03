import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { OPEN_STATUSES } from '../config/constants';
import { Assignment } from '../models/Assignment';
import { Ticket } from '../models/Ticket';
import { TicketHistory } from '../models/TicketHistory';
import { User } from '../models/User';

const day = (d: Date) => d.toISOString().slice(0, 10);
const hours = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 3_600_000;
const r1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? r1(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

export interface ReportRange {
  from: Date;
  to: Date;
}

export async function buildReport({ from, to }: ReportRange) {
  const now = new Date();
  const range = { $gte: from, $lte: to };
  const [created, resolved, assignments, qaEvents, overdueRows, reopenedRows, users] = await Promise.all([
    Ticket.find({ createdAt: range }).populate('assignee', 'name').lean(),
    Ticket.find({ resolvedAt: range }).populate('assignee', 'name').lean(),
    Assignment.find({ createdAt: range }).populate('ticket', 'createdAt').lean(),
    TicketHistory.find({ eventType: { $in: ['TESTING_PASSED', 'TESTING_FAILED'] }, createdAt: range }).select('eventType performer performerName').lean(),
    Ticket.find({ status: { $in: OPEN_STATUSES }, slaDueAt: { $lt: now } }).populate('assignee', 'name').sort({ slaDueAt: 1 }).limit(100).lean(),
    Ticket.find({ reopenCount: { $gt: 0 }, updatedAt: { $gte: from } }).populate('assignee', 'name').sort({ reopenCount: -1 }).limit(100).lean(),
    User.find({ role: { $in: ['STAFF', 'TESTER'] } }).select('name role').lean(),
  ]);

  // ---- volume (daily + monthly)
  const daily = new Map<string, { created: number; resolved: number }>();
  const monthly = new Map<string, { created: number; resolved: number }>();
  const bump = (m: Map<string, { created: number; resolved: number }>, k: string, f: 'created' | 'resolved') => {
    const row = m.get(k) ?? { created: 0, resolved: 0 };
    row[f] += 1;
    m.set(k, row);
  };
  for (const t of created) { bump(daily, day(t.createdAt), 'created'); bump(monthly, day(t.createdAt).slice(0, 7), 'created'); }
  for (const t of resolved) { bump(daily, day(t.resolvedAt!), 'resolved'); bump(monthly, day(t.resolvedAt!).slice(0, 7), 'resolved'); }
  const toRows = (m: Map<string, { created: number; resolved: number }>) =>
    [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, ...v }));

  // ---- resolution time
  const resTimes = resolved.map((t) => hours(t.createdAt, t.resolvedAt!));
  const responded = created.filter((t) => t.firstResponseAt);
  const withTarget = responded.filter((t) => t.responseDueAt);
  const responseMet = withTarget.filter((t) => t.firstResponseAt! <= t.responseDueAt!).length;

  const group = (rows: any[], key: string) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r[key], (m.get(r[key]) ?? 0) + 1);
    return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  };

  // ---- staff performance
  const staff = users.filter((u) => u.role === 'STAFF');
  const staffPerformance = staff.map((u) => {
    const id = String(u._id);
    const done = resolved.filter((t) => t.assignee && String((t.assignee as any)._id) === id);
    const assigned = assignments.filter((a) => a.kind === 'DEV' && String(a.assignee) === id).length;
    const met = done.filter((t) => t.slaDueAt && t.resolvedAt! <= t.slaDueAt).length;
    return {
      name: u.name,
      assigned,
      completed: done.length,
      avgResolutionHours: avg(done.map((t) => hours(t.createdAt, t.resolvedAt!))),
      qaRejections: done.reduce((s, t) => s + (t.qaRounds ?? 0), 0),
      slaMetPercent: done.length ? Math.round((met / done.length) * 100) : null,
    };
  }).sort((a, b) => b.completed - a.completed);

  // ---- tester performance
  const testers = users.filter((u) => u.role === 'TESTER');
  const testerPerformance = testers.map((u) => {
    const mine = qaEvents.filter((e) => String(e.performer) === String(u._id));
    const passed = mine.filter((e) => e.eventType === 'TESTING_PASSED').length;
    const failed = mine.length - passed;
    return { name: u.name, tested: mine.length, passed, failed, passRate: mine.length ? Math.round((passed / mine.length) * 100) : null };
  }).sort((a, b) => b.tested - a.tested);

  // ---- assignment performance
  const dev = assignments.filter((a) => a.kind === 'DEV');
  const accepted = dev.filter((a) => a.status === 'ACCEPTED' || a.status === 'COMPLETED' || a.respondedAt && a.status === 'REASSIGNED').length;
  const rejected = dev.filter((a) => a.status === 'REJECTED').length;
  const firstByTicket = new Map<string, Date>();
  for (const a of dev) {
    const t: any = a.ticket;
    if (!t?._id) continue;
    const k = String(t._id);
    const timeToAssign = a.createdAt;
    if (!firstByTicket.has(k) || timeToAssign < firstByTicket.get(k)!) firstByTicket.set(k, timeToAssign);
  }
  const hoursToAssign = dev.filter((a) => !a.previousAssignee && (a.ticket as any)?.createdAt).map((a) => hours((a.ticket as any).createdAt, a.createdAt));
  const assignmentPerformance = {
    totalAssignments: dev.length,
    avgHoursToAssign: avg(hoursToAssign),
    acceptanceRate: accepted + rejected ? Math.round((accepted / (accepted + rejected)) * 100) : null,
    rejected,
    reassignments: dev.filter((a) => a.previousAssignee).length,
    overrides: assignments.filter((a) => a.override).length,
    bestMatchRate: dev.length ? Math.round((dev.filter((a) => a.isBestMatch).length / dev.length) * 100) : null,
  };

  const passed = qaEvents.filter((e) => e.eventType === 'TESTING_PASSED').length;
  const failed = qaEvents.length - passed;
  const pendingCount = await Ticket.countDocuments({ status: { $in: ['NEW', 'OPEN', 'ASSIGNED', 'IN_PROGRESS', 'CODE_REVIEW', 'QA_PENDING', 'TESTING', 'ON_HOLD', 'REOPENED'] } });

  return {
    range: { from, to },
    totals: {
      created: created.length,
      resolved: resolved.length,
      pendingNow: pendingCount,
      overdueNow: overdueRows.length,
      reopened: reopenedRows.length,
      avgResolutionHours: avg(resTimes),
      avgFirstResponseHours: avg(responded.map((t) => hours(t.createdAt, t.firstResponseAt!))),
      responseMetPercent: withTarget.length ? Math.round((responseMet / withTarget.length) * 100) : null,
      qaRejectionRate: qaEvents.length ? Math.round((failed / qaEvents.length) * 100) : null,
      qaTests: qaEvents.length,
    },
    volume: { daily: toRows(daily), monthly: toRows(monthly) },
    byCategory: group(created, 'category'),
    byPriority: group(created, 'priority'),
    byStatus: group(created, 'status'),
    staffPerformance,
    testerPerformance,
    assignmentPerformance,
    overdue: overdueRows.map((t) => ({ ticketId: t.ticketId, title: t.title, priority: t.priority, status: t.status, assignee: (t.assignee as any)?.name ?? 'Unassigned', hoursOverdue: r1(hours(t.slaDueAt!, now)) })),
    reopened: reopenedRows.map((t) => ({ ticketId: t.ticketId, title: t.title, reopenCount: t.reopenCount, status: t.status, assignee: (t.assignee as any)?.name ?? 'Unassigned' })),
    tickets: created.map((t) => ({
      ticketId: t.ticketId, title: t.title, category: t.category, priority: t.priority, status: t.status,
      assignee: (t.assignee as any)?.name ?? '', createdAt: t.createdAt.toISOString(), resolvedAt: t.resolvedAt?.toISOString() ?? '',
      resolutionHours: t.resolvedAt ? r1(hours(t.createdAt, t.resolvedAt)) : '', reopenCount: t.reopenCount,
    })),
  };
}

type Report = Awaited<ReturnType<typeof buildReport>>;

const csvCell = (v: unknown) => {
  let s = String(v ?? '');
  // neutralise spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function reportToCsv(r: Report) {
  const cols = ['ticketId', 'title', 'category', 'priority', 'status', 'assignee', 'createdAt', 'resolvedAt', 'resolutionHours', 'reopenCount'] as const;
  return [cols.join(','), ...r.tickets.map((t) => cols.map((c) => csvCell((t as any)[c])).join(','))].join('\n');
}

export async function reportToXlsx(r: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PrismFlow';
  wb.created = new Date();
  const sheet = (name: string, rows: Array<Record<string, unknown>>) => {
    const ws = wb.addWorksheet(name);
    if (!rows.length) { ws.addRow(['No data for this range']); return; }
    const keys = Object.keys(rows[0]);
    ws.columns = keys.map((k) => ({ header: k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), key: k, width: Math.max(14, k.length + 6) }));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } };
    for (const row of rows) {
      const safe: Record<string, unknown> = {};
      for (const k of keys) safe[k] = typeof row[k] === 'string' && /^[=+\-@]/.test(row[k] as string) ? `'${row[k]}` : row[k];
      ws.addRow(safe);
    }
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  };
  sheet('Summary', [
    { metric: 'Range from', value: day(r.range.from) }, { metric: 'Range to', value: day(r.range.to) },
    ...Object.entries(r.totals).map(([metric, value]) => ({ metric, value: value ?? 'n/a' })),
    ...Object.entries(r.assignmentPerformance).map(([metric, value]) => ({ metric: `assignment: ${metric}`, value: value ?? 'n/a' })),
  ]);
  sheet('Daily volume', r.volume.daily);
  sheet('Monthly volume', r.volume.monthly);
  sheet('By category', r.byCategory);
  sheet('By priority', r.byPriority);
  sheet('Staff performance', r.staffPerformance);
  sheet('Tester performance', r.testerPerformance);
  sheet('Overdue', r.overdue);
  sheet('Reopened', r.reopened);
  sheet('Tickets', r.tickets);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function reportToPdf(r: Report): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'PrismFlow report', Author: 'PrismFlow' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const h = (t: string) => { doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).fillColor('#1e1b4b').text(t).moveDown(0.2); doc.font('Helvetica').fontSize(9).fillColor('#111827'); };
    const table = (head: string[], rows: Array<Array<unknown>>, widths: number[]) => {
      const draw = (cells: unknown[], bold = false) => {
        if (doc.y > 760) doc.addPage();
        const y = doc.y;
        let x = 40;
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
        cells.forEach((c, i) => { doc.text(String(c ?? '–'), x, y, { width: widths[i] - 6, lineBreak: false, ellipsis: true }); x += widths[i]; });
        doc.y = y + 13;
        doc.x = 40;
      };
      draw(head, true);
      if (!rows.length) draw(['No data for this range']);
      rows.forEach((row) => draw(row));
    };
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#4f46e5').text('PrismFlow');
    doc.font('Helvetica').fontSize(10).fillColor('#374151').text(`Ticket report · ${day(r.range.from)} to ${day(r.range.to)}`);
    h('Summary');
    table(['Metric', 'Value'], Object.entries(r.totals).map(([k, v]) => [k, v ?? 'n/a']), [260, 200]);
    h('Assignment performance');
    table(['Metric', 'Value'], Object.entries(r.assignmentPerformance).map(([k, v]) => [k, v ?? 'n/a']), [260, 200]);
    h('Staff performance');
    table(['Name', 'Assigned', 'Completed', 'Avg hrs', 'QA rejections', 'SLA met %'], r.staffPerformance.map((s) => [s.name, s.assigned, s.completed, s.avgResolutionHours, s.qaRejections, s.slaMetPercent]), [140, 60, 70, 60, 80, 70]);
    h('Tester performance');
    table(['Name', 'Tested', 'Passed', 'Failed', 'Pass rate %'], r.testerPerformance.map((s) => [s.name, s.tested, s.passed, s.failed, s.passRate]), [160, 70, 70, 70, 80]);
    h('By category');
    table(['Category', 'Tickets'], r.byCategory.map((c) => [c.name, c.count]), [260, 100]);
    h('By priority');
    table(['Priority', 'Tickets'], r.byPriority.map((c) => [c.name, c.count]), [260, 100]);
    h('Overdue tickets');
    table(['Ticket', 'Title', 'Priority', 'Assignee', 'Hours overdue'], r.overdue.slice(0, 25).map((o) => [o.ticketId, o.title, o.priority, o.assignee, o.hoursOverdue]), [60, 230, 60, 90, 80]);
    h('Reopened tickets');
    table(['Ticket', 'Title', 'Reopens', 'Assignee'], r.reopened.slice(0, 25).map((o) => [o.ticketId, o.title, o.reopenCount, o.assignee]), [60, 290, 60, 110]);
    doc.end();
  });
}
