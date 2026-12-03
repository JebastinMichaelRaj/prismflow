import { isTest } from '../config/env';

const fmt = (level: string, msg: string, extra?: unknown) =>
  `${new Date().toISOString()} [${level}] ${msg}${extra ? ' ' + JSON.stringify(extra) : ''}`;

export const logger = {
  info: (m: string, e?: unknown) => !isTest && console.log(fmt('info', m, e)),
  warn: (m: string, e?: unknown) => !isTest && console.warn(fmt('warn', m, e)),
  error: (m: string, e?: unknown) => !isTest && console.error(fmt('error', m, e)),
};
