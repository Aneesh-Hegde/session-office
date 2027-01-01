import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './office.js';

const KINDS = { 'image/png': ['png', [0x89, 0x50, 0x4e, 0x47]], 'image/jpeg': ['jpg', [0xff, 0xd8, 0xff]] };
const NAME = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(png|jpg)$/;
const LIMIT = 8e6;
const KEEP = 30 * 86400000;
export const MOST = 6;

export class Pictures {
  constructor(dir) {
    this.dir = dir;
  }

  async save(req) {
    const [ext, start] = KINDS[req.headers['content-type']] || [];
    if (!ext) throw new UserError('Only PNG and JPEG pictures can be sent.');
    const parts = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > LIMIT) throw new UserError('That picture is too large.');
      parts.push(chunk);
    }
    const data = Buffer.concat(parts);
    if (!start.every((b, i) => data[i] === b)) throw new UserError('That file is not a picture.');
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.tidy();
    const id = `${randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(this.dir, id), data, { mode: 0o600 });
    return { id };
  }

  find(ids = []) {
    if (!Array.isArray(ids) || ids.length > MOST) throw new UserError(`Send up to ${MOST} pictures at a time.`);
    return ids.map((id) => {
      const file = typeof id === 'string' && NAME.test(id) && path.join(this.dir, id);
      if (!file || !fs.existsSync(file)) throw new UserError('That picture is gone. Add it again.');
      return { file, type: id.endsWith('.png') ? 'image/png' : 'image/jpeg' };
    });
  }

  tidy() {
    for (const f of fs.readdirSync(this.dir)) {
      const file = path.join(this.dir, f);
      if (NAME.test(f) && Date.now() - fs.statSync(file).mtimeMs > KEEP) fs.rmSync(file);
    }
  }
}
