import request from 'supertest';
import { createApp } from '../app';
import { env } from '../config/env';

export const app = createApp();
export const PASSWORD = env.SEED_PASSWORD;

export interface Client {
  token: string;
  cookie: string;
  user: any;
  get: (url: string) => request.Test;
  post: (url: string, body?: object) => request.Test;
  patch: (url: string, body?: object) => request.Test;
  put: (url: string, body?: object) => request.Test;
  del: (url: string) => request.Test;
  upload: (url: string, files: Array<{ name: string; data: Buffer }>, fields?: Record<string, string>) => request.Test;
}

export async function login(email: string, portal?: string): Promise<Client> {
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD, ...(portal ? { portal } : {}) });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return wrap(res.body.data.accessToken, (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0], res.body.data.user);
}

export function wrap(token: string, cookie: string, user: any): Client {
  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  return {
    token, cookie, user,
    get: (u) => auth(request(app).get(`/api${u}`)),
    post: (u, b) => auth(request(app).post(`/api${u}`)).send(b ?? {}),
    patch: (u, b) => auth(request(app).patch(`/api${u}`)).send(b ?? {}),
    put: (u, b) => auth(request(app).put(`/api${u}`)).send(b ?? {}),
    del: (u) => auth(request(app).delete(`/api${u}`)),
    upload: (u, files, fields = {}) => {
      let r = auth(request(app).post(`/api${u}`));
      for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
      for (const f of files) r = r.attach('files', f.data, f.name);
      return r;
    },
  };
}

export const em = (k: string) => `${k}@prismflow.test`;
export const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex');
export const future = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
