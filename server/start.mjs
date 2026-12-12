import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './proxy.mjs';

process.umask(0o077);
const dir = join(homedir(),'Library','Application Support','MeowTeach');
mkdirSync(dir,{recursive:true,mode:0o700});
const keyPath = join(dir,'local.key');
const database = join(dir,'accounts.sqlite');
if (!existsSync(database) && !existsSync(keyPath)) writeFileSync(keyPath,randomBytes(32),{flag:'wx',mode:0o600});
const master = readFileSync(keyPath);
if (master.length !== 32) throw new Error('本机加密文件损坏');
const enrollment = join(dir,'enroll.json');
const enroll = existsSync(enrollment) ? JSON.parse(readFileSync(enrollment,'utf8')).ENROLL : undefined;
createApp({database,master,enroll,dist:join(import.meta.dirname,'../dist')}).listen(5173,'127.0.0.1');
