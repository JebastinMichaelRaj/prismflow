import http from 'http';
import { AddressInfo } from 'net';
import { io as client, Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { connectDB, disconnectDB } from '../config/db';
import { seedDatabase } from '../scripts/seedData';
import { closeSocket, initSocket } from '../sockets/io';
import { PNG, em, login, Client } from './helpers';

let server: http.Server;
let url: string;
let admin: Client, sarah: Client, alex: Client, marcus: Client;
const open: Socket[] = [];

const connect = (token?: string) =>
  new Promise<Socket>((resolve, reject) => {
    const s = client(url, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
    open.push(s);
    s.on('connect', () => resolve(s));
    s.on('connect_error', (e) => reject(e));
  });
const next = <T>(s: Socket, ev: string, ms = 3000) => new Promise<T>((resolve, reject) => { const t = setTimeout(() => reject(new Error(`no ${ev} within ${ms}ms`)), ms); s.once(ev, (p: T) => { clearTimeout(t); resolve(p); }); });
const silent = (s: Socket, ev: string, ms = 600) => new Promise<boolean>((resolve) => { let got = false; s.once(ev, () => { got = true; }); setTimeout(() => resolve(!got), ms); });

beforeAll(async () => {
  await connectDB();
  await seedDatabase({ reset: true });
  server = http.createServer(createApp());
  initSocket(server, ['http://localhost:5173']);
  await new Promise<void>((r) => server.listen(0, r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  [admin, sarah, alex, marcus] = await Promise.all([login(em('admin')), login(em('sarah.jenkins')), login(em('alex.rivera')), login(em('marcus.chen'))]);
});
afterAll(async () => {
  open.forEach((s) => s.disconnect());
  closeSocket();
  await new Promise((r) => server.close(r));
  await disconnectDB();
});

describe('real-time notifications (Socket.IO)', () => {
  it('rejects unauthenticated and forged connections', async () => {
    await expect(connect()).rejects.toThrow(/unauthorized/);
    await expect(connect('not-a-jwt')).rejects.toThrow(/unauthorized/);
  });

  it('pushes a notification to the assignee the moment a ticket is assigned, and to nobody else', async () => {
    const [sSarah, sMarcus] = await Promise.all([connect(sarah.token), connect(marcus.token)]);
    const got = next<{ type: string; title: string; ticketId: string }>(sSarah, 'notification');
    const quiet = silent(sMarcus, 'notification');
    const t = (await alex.post('/tickets', { title: 'Socket probe ticket here', description: 'Created to prove real-time delivery works.', category: 'Backend', priority: 'MEDIUM' })).body.data;
    await admin.post(`/tickets/${t.ticketId}/status`, { status: 'OPEN' });
    const res = await admin.post(`/tickets/${t.ticketId}/assign`, { assigneeId: sarah.user.id });
    expect(res.status).toBe(200);
    // sarah may first receive other events; wait for the assignment one
    let n = await got;
    for (let i = 0; i < 4 && n.type !== 'ASSIGNED'; i++) n = await next(sSarah, 'notification');
    expect(n).toMatchObject({ type: 'ASSIGNED', ticketId: t.ticketId });
    expect(await quiet).toBe(true);
  });

  it('pushes ticket:updated to the people on a ticket so open pages refresh', async () => {
    const sAlex = await connect(alex.token);
    const t = (await alex.post('/tickets', { title: 'Live refresh probe ticket', description: 'Created to prove live refresh events work.', category: 'Backend' })).body.data;
    const updated = next<{ ticketId: string; status: string }>(sAlex, 'ticket:updated');
    await admin.post(`/tickets/${t.ticketId}/status`, { status: 'OPEN' });
    expect(await updated).toMatchObject({ ticketId: t.ticketId, status: 'OPEN' });
  });

  it('admins receive new-ticket alerts; a user does not receive other users’ alerts', async () => {
    const [sAdmin, sAlex] = await Promise.all([connect(admin.token), connect(alex.token)]);
    const adminGot = next<{ type: string; message: string }>(sAdmin, 'notification');
    const alexQuiet = silent(sAlex, 'notification', 800);
    const jordan = await login(em('jordan.lee'));
    await jordan.post('/tickets', { title: 'Admin alert probe ticket', description: 'Created to prove admins are notified in real time.', category: 'Backend' });
    expect((await adminGot).type).toBe('TICKET_CREATED');
    expect(await alexQuiet).toBe(true);
  });

  it('stops delivering after the session is revoked (sign-out everywhere)', async () => {
    const tmp = await login(em('tomas.berg'));
    await new Promise((r) => setTimeout(r, 1100));
    await tmp.post('/auth/logout-all');
    await expect(connect(tmp.token)).rejects.toThrow(/unauthorized/);
    void PNG;
  });
});
