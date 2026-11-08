import fs from 'node:fs';
import path from 'node:path';

/*
  A JSON file with an in-memory copy. Reads are instant; every change is applied to the copy and then written
  atomically (a temp file, then a rename), one write at a time, so a crash never leaves half a file.
*/
export class JsonStore {
  constructor(file, initial) {
    this.file = file;
    this.data = initial();
    this.queue = Promise.resolve();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file)) {
      try {
        this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (err) {
        // keep the damaged file for inspection instead of silently overwriting it
        const bad = `${file}.corrupt-${Date.now()}`;
        fs.renameSync(file, bad);
        console.error(`Could not read ${file} (${err.message}); moved to ${bad} and started fresh`);
      }
    }
  }

  /** Runs `fn(data)` and persists the result. Calls are serialized, so `fn` never sees a half-applied change. */
  update(fn) {
    const run = this.queue.then(async () => {
      const result = fn(this.data);
      await this.#write();
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async #write() {
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify(this.data), 'utf8');
    for (let attempt = 0; ; attempt++) {
      try {
        await fs.promises.rename(tmp, this.file);
        return;
      } catch (err) {
        // Windows can hold the target briefly (antivirus, indexer); a few quick retries are enough
        if (attempt >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
        await new Promise(r => setTimeout(r, 30 * (attempt + 1)));
      }
    }
  }

  /** Resolves once every queued write has reached the disk. */
  flush() {
    return this.queue;
  }
}
