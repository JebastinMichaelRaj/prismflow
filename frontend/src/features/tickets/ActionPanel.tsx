import { CheckCircle2, ClipboardCheck, FlaskConical, GitBranchPlus, Pause, Pencil, Play, RotateCcw, Send, Star, ThumbsDown, ThumbsUp, TrendingUp, UserPlus, Ban, XCircle, Undo2, Lock } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { Banner } from '../../components/ui/Feedback';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Feedback';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ticketApi } from '../../services/endpoints';
import type { Status, TicketDetail } from '../../types';
import { AssignModal } from '../assignment/AssignModal';
import { EditTicketDialog, FeedbackDialog, ProgressDialog, ReasonDialog, SubmitReviewDialog, TestResultDialog } from './Dialogs';

type Dlg = null | 'reject' | 'hold' | 'cancel' | 'reopen' | 'changes' | 'sendback' | 'rejectAssign' | 'review' | 'progress' | 'result' | 'feedback' | 'edit' | 'assign' | 'assignTester' | 'confirmClose' | 'confirmQA';

function Btn({ children, onClick, tone = 'secondary', busy, icon }: { children: ReactNode; onClick: () => void; tone?: 'primary' | 'secondary' | 'danger'; busy?: boolean; icon?: ReactNode }) {
  return <button className={`btn btn-${tone} w-full justify-start`} onClick={onClick} disabled={busy}>{busy ? <Spinner /> : icon}{children}</button>;
}

export function ActionPanel({ ticket, onChanged }: { ticket: TicketDetail; onChanged: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const [dlg, setDlg] = useState<Dlg>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const role = user!.role;
  const to = (s: Status) => ticket.actions.find((a) => a.to === s);
  const close = () => setDlg(null);

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast.success(ok); onChanged(); }
    catch (e) { toast.fail(e, 'Action failed'); }
    setBusy(null);
  };
  /** for dialogs: throw to keep the dialog open, resolve to close it */
  const dlgAct = (fn: () => Promise<unknown>, ok: string) => async () => { await fn(); toast.success(ok); onChanged(); };

  const items: ReactNode[] = [];
  const add = (k: string, n: ReactNode) => items.push(<div key={k}>{n}</div>);

  // ---- developer / tester must respond to a new assignment first
  if (ticket.pendingResponse) {
    add('accept', <Btn tone="primary" busy={busy === 'accept'} icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => act('accept', () => ticketApi.respond(ticket.ticketId, true), 'Assignment accepted')}>Accept assignment</Btn>);
    add('reject', <Btn tone="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => setDlg('rejectAssign')}>Reject with reason</Btn>);
  }
  // ---- developer
  if (to('IN_PROGRESS') && role === 'STAFF' && !ticket.pendingResponse && (ticket.status === 'REOPENED' || ticket.assignment?.mine?.status === 'ACCEPTED')) {
    add('start', <Btn tone="primary" busy={busy === 'start'} icon={<Play className="h-4 w-4" />} onClick={() => act('start', () => ticketApi.start(ticket.ticketId), 'Work started')}>Start work</Btn>);
  }
  if (ticket.status === 'IN_PROGRESS' && ticket.flags.isAssignee && role === 'STAFF') add('progress', <Btn icon={<TrendingUp className="h-4 w-4" />} onClick={() => setDlg('progress')}>Post progress update</Btn>);
  if (to('CODE_REVIEW')) add('review', <Btn tone="primary" icon={<Send className="h-4 w-4" />} onClick={() => setDlg('review')}>Submit for code review</Btn>);
  if (ticket.status === 'CODE_REVIEW' && to('QA_PENDING')) {
    add('qa', <Btn tone="primary" icon={<ClipboardCheck className="h-4 w-4" />} onClick={() => setDlg('confirmQA')}>Approve review · send to QA</Btn>);
  }
  if (ticket.status === 'CODE_REVIEW' && to('IN_PROGRESS')) add('changes', <Btn icon={<Undo2 className="h-4 w-4" />} onClick={() => setDlg('changes')}>Request changes</Btn>);

  // ---- tester
  if (to('TESTING') && role === 'TESTER') add('qastart', <Btn tone="primary" busy={busy === 'qastart'} icon={<FlaskConical className="h-4 w-4" />} onClick={() => act('qastart', () => ticketApi.qaStart(ticket.ticketId), 'Testing started')}>Start testing</Btn>);
  if (ticket.status === 'TESTING' && ticket.flags.isTester && role === 'TESTER') add('result', <Btn tone="primary" icon={<ThumbsUp className="h-4 w-4" />} onClick={() => setDlg('result')}>Record test result</Btn>);

  // ---- admin
  if (ticket.flags.canAssign) add('assign', <Btn tone={ticket.assignee ? 'secondary' : 'primary'} icon={ticket.assignee ? <GitBranchPlus className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />} onClick={() => setDlg('assign')}>{ticket.assignee ? 'Reassign developer' : 'Assign developer'}</Btn>);
  if (ticket.flags.canAssignTester) add('assignT', <Btn icon={<FlaskConical className="h-4 w-4" />} onClick={() => setDlg('assignTester')}>{ticket.tester ? 'Change tester' : 'Assign tester'}</Btn>);
  if (to('OPEN') && ticket.status === 'NEW') add('open', <Btn tone="primary" busy={busy === 'open'} icon={<ClipboardCheck className="h-4 w-4" />} onClick={() => act('open', () => ticketApi.setStatus(ticket.ticketId, 'OPEN'), 'Ticket reviewed and opened')}>Mark reviewed · open</Btn>);
  if (ticket.status === 'QA_PENDING' && to('IN_PROGRESS')) add('sendback', <Btn icon={<Undo2 className="h-4 w-4" />} onClick={() => setDlg('sendback')}>Send back to developer</Btn>);

  // ---- shared lifecycle
  if (ticket.status === 'ON_HOLD') {
    const resume = ticket.actions.find((a) => a.label === 'Resume' && a.to === ticket.holdPreviousStatus) ?? ticket.actions.find((a) => a.label === 'Resume');
    if (resume) add('resume', <Btn tone="primary" busy={busy === 'resume'} icon={<Play className="h-4 w-4" />} onClick={() => act('resume', () => ticketApi.resume(ticket.ticketId), 'Ticket resumed')}>Resume work</Btn>);
  }
  if (to('ON_HOLD')) add('hold', <Btn icon={<Pause className="h-4 w-4" />} onClick={() => setDlg('hold')}>Put on hold</Btn>);
  if (to('CLOSED')) add('close', <Btn tone={role === 'USER' ? 'primary' : 'secondary'} icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => setDlg('confirmClose')}>{role === 'USER' ? 'Confirm resolved · close' : 'Close ticket'}</Btn>);
  if (to('REOPENED')) add('reopen', <Btn icon={<RotateCcw className="h-4 w-4" />} onClick={() => setDlg('reopen')}>Reopen with reason</Btn>);
  if (ticket.flags.canGiveFeedback) add('feedback', <Btn icon={<Star className="h-4 w-4" />} onClick={() => setDlg('feedback')}>Rate this resolution</Btn>);
  if (ticket.flags.canEdit && !['CLOSED', 'CANCELLED', 'REJECTED'].includes(ticket.status)) add('edit', <Btn icon={<Pencil className="h-4 w-4" />} onClick={() => setDlg('edit')}>Edit details</Btn>);
  if (to('REJECTED')) add('reject2', <Btn tone="danger" icon={<ThumbsDown className="h-4 w-4" />} onClick={() => setDlg('reject')}>Reject ticket</Btn>);
  if (to('CANCELLED')) add('cancel', <Btn tone="danger" icon={<Ban className="h-4 w-4" />} onClick={() => setDlg('cancel')}>Cancel ticket</Btn>);

  const waiting = ticket.status === 'ASSIGNED' && ticket.flags.isAssignee && ticket.assignment?.mine?.status === 'ACCEPTED';
  return (
    <div className="space-y-2.5">
      {ticket.pendingResponse && <Banner tone="info">You have been assigned this ticket. Accept it to start, or reject it with a reason.</Banner>}
      {waiting && <Banner tone="ok">Accepted. You can start work whenever you’re ready.</Banner>}
      {ticket.status === 'QA_PENDING' && role === 'TESTER' && ticket.assignment?.mine?.status === 'PENDING' && <Banner tone="info">Accept the testing assignment, or start testing straight away.</Banner>}
      {items.length === 0 ? (
        <p className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2.5 text-xs text-muted"><Lock className="h-3.5 w-3.5" />No actions available to you at this stage.</p>
      ) : items}

      <ReasonDialog open={dlg === 'rejectAssign'} onClose={close} title="Reject this assignment" description="The ticket returns to the admin queue with your reason." label="Why can’t you take this?" confirmLabel="Reject assignment" danger
        onSubmit={(r) => dlgAct(() => ticketApi.respond(ticket.ticketId, false, r), 'Assignment rejected')()} />
      <ReasonDialog open={dlg === 'reject'} onClose={close} title="Reject ticket" description="The requester will see this reason." label="Reason" confirmLabel="Reject ticket" danger onSubmit={(r) => dlgAct(() => ticketApi.setStatus(ticket.ticketId, 'REJECTED', r), 'Ticket rejected')()} />
      <ReasonDialog open={dlg === 'cancel'} onClose={close} title="Cancel ticket" description="Cancelled tickets cannot be reopened." label="Reason" confirmLabel="Cancel ticket" danger onSubmit={(r) => dlgAct(() => ticketApi.setStatus(ticket.ticketId, 'CANCELLED', r), 'Ticket cancelled')()} />
      <ReasonDialog open={dlg === 'hold'} onClose={close} title="Put ticket on hold" description="The SLA clock keeps running. Resume restores the previous stage." label="Why is it on hold?" confirmLabel="Put on hold" onSubmit={(r) => dlgAct(() => ticketApi.setStatus(ticket.ticketId, 'ON_HOLD', r), 'Ticket on hold')()} />
      <ReasonDialog open={dlg === 'reopen'} onClose={close} title="Reopen ticket" description="The developer is notified and the SLA clock restarts." label="What is still wrong?" confirmLabel="Reopen" onSubmit={(r) => dlgAct(() => ticketApi.reopen(ticket.ticketId, r), 'Ticket reopened')()} />
      <ReasonDialog open={dlg === 'changes'} onClose={close} title="Request changes" description="Sends the ticket back to in-progress." label="What needs to change?" confirmLabel="Request changes" onSubmit={(r) => dlgAct(() => ticketApi.setStatus(ticket.ticketId, 'IN_PROGRESS', r), 'Changes requested')()} />
      <ReasonDialog open={dlg === 'sendback'} onClose={close} title="Send back to developer" description="Use when the ticket was submitted to QA by mistake." label="Reason" confirmLabel="Send back" onSubmit={(r) => dlgAct(() => ticketApi.sendBack(ticket.ticketId, r), 'Sent back to developer')()} />
      <SubmitReviewDialog open={dlg === 'review'} onClose={close} onSubmit={(s, d) => dlgAct(() => ticketApi.submitReview(ticket.ticketId, s, d), 'Submitted for code review')()} />
      <ProgressDialog open={dlg === 'progress'} onClose={close} current={ticket.progress} onSubmit={(p, n) => dlgAct(() => ticketApi.progress(ticket.ticketId, p, n), 'Progress posted')()} />
      <TestResultDialog open={dlg === 'result'} onClose={close} ticket={ticket} onSubmit={(b) => dlgAct(() => ticketApi.qaResult(ticket.ticketId, b), b.result === 'PASSED' ? 'Ticket approved' : 'Returned to developer')()} />
      <FeedbackDialog open={dlg === 'feedback'} onClose={close} onSubmit={(r, c) => dlgAct(() => ticketApi.feedback(ticket.ticketId, r, c), 'Thanks for the feedback')()} />
      <EditTicketDialog open={dlg === 'edit'} onClose={close} ticket={ticket} isAdmin={role === 'ADMIN'} onSubmit={(p) => dlgAct(() => ticketApi.update(ticket.ticketId, p), 'Ticket updated')()} />
      <AssignModal open={dlg === 'assign'} onClose={close} tickets={[ticket.ticketId]} kind="DEV" onDone={onChanged} />
      <AssignModal open={dlg === 'assignTester'} onClose={close} tickets={[ticket.ticketId]} kind="TEST" onDone={onChanged} />
      <ConfirmDialog open={dlg === 'confirmClose'} title="Close this ticket?" confirmLabel="Close ticket" busy={busy === 'close'} onCancel={close}
        message={<p>{role === 'USER' ? 'This confirms the fix works for you. You can still reopen it later with a reason.' : 'The ticket will be marked closed. The requester can still reopen it.'}</p>}
        onConfirm={async () => { close(); await act('close', () => ticketApi.close(ticket.ticketId), 'Ticket closed'); }} />
      <ConfirmDialog open={dlg === 'confirmQA'} title="Send to QA?" confirmLabel="Send to QA" onCancel={close}
        message={<p>Code review is complete. {ticket.tester ? <>The ticket goes to <b>{ticket.tester.name}</b> for testing.</> : <>No tester is assigned yet — admins will be notified to assign one.</>}</p>}
        onConfirm={async () => { close(); await act('qa', () => ticketApi.completeReview(ticket.ticketId), 'Sent to QA'); }} />
    </div>
  );
}
