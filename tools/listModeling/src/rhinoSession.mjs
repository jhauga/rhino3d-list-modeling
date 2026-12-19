// Rhino for --resolve: one Rhino for a whole run, talked to through a folder.
//
// The script rhino/resolve_report.py runs inside Rhino and stays there. The command and
// the script share a folder, the mailbox. The command writes session.json before Rhino
// starts, then one request file at a time; the script writes ready.json once it runs, then
// one reply file for each request. Every file is written beside its name and renamed, so a
// file that is there is whole. The script ends when it is told to stop, or when the
// mailbox is gone.

import path from 'node:path';

import { SESSION_VARIABLE, resolveDriverPath, rhinoCommand, startRhino, stopProcess, waitForEnd, waitForReport } from './rhino.mjs';

/** The List Modeling plugin, which the script loads when it is installed. */
export const PLUGIN_ID = 'bc495df2-2c09-4174-b7a2-08371188cae7';

/** The width and height of a view the script captures. */
export const VIEW_SIZE = Object.freeze([800, 450]);

// After a request to stop with close: how long Rhino gets to end by itself.
const CLOSE_WAIT_MS = 20000;
// How long the script gets to answer a request to stop.
const STOP_WAIT_MS = 30000;

/**
 * The date in the name of a backup: month, day and the last two digits of the year.
 *
 * @param {Date} date
 * @returns {string} for example 03-09-26
 */
export function backupStamp(date) {
  const two = (value) => String(value).padStart(2, '0');
  return `${two(date.getMonth() + 1)}-${two(date.getDate())}-${two(date.getFullYear() % 100)}`;
}

/**
 * The command that starts Rhino for a resolve run.
 *
 * @param {string} program the Rhino program, as `findRhino` gives it
 * @param {{ toolDir?: string, platform: string }} machine
 */
export function sessionCommand(program, { toolDir, platform }) {
  return rhinoCommand(program, resolveDriverPath(toolDir), { platform });
}

/**
 * Starts Rhino with the script of a resolve run and waits until the script says it is
 * ready.
 *
 * @param {object} start
 * @param {string} start.program the Rhino program
 * @param {string} start.root the real path of the folder the run may write in
 * @param {string} start.record the folder the run keeps its record in
 * @param {string} start.stamp the date in the names of backups, from `backupStamp`
 * @param {number} start.timeoutMs how long Rhino may take to get ready; 0 for no limit
 * @param {() => boolean} [start.isStopped] true once the person has stopped the run
 * @param {object} io the machine of the run: `fs`, `env`, `platform`, `tmpdir`, and the
 *   optional `toolDir`, `startRhino`, `pollMs` and `closeWaitMs`
 * @returns {Promise<Session>} `ready` holds what the script wrote when it started; when it
 *   never did, `problem` says why: `notStarted`, `ended`, `timedOut`, `unreadable` or
 *   `interrupted`
 */
export async function startSession({ program, root, record, stamp, timeoutMs, isStopped }, io) {
  const folder = io.fs.mkdtempSync(path.join(io.tmpdir, 'list-modeling-resolve-'));
  writeWhole(path.join(folder, 'session.json'), { root, record, stamp, viewSize: [...VIEW_SIZE], pluginId: PLUGIN_ID }, io.fs);

  const command = sessionCommand(program, io);
  const rhino = (io.startRhino ?? startRhino)(command, { env: { ...io.env, [SESSION_VARIABLE]: folder } });
  const started = await waitForReport({ reportFile: path.join(folder, 'ready.json'), rhino, timeoutMs, fs: io.fs, pollMs: io.pollMs, isStopped });

  let count = 0;
  let over = false;

  const session = {
    folder,
    command,
    pid: rhino.pid,
    ready: started.report ?? null,
    problem: started.report ? null : started,

    /**
     * Sends one request and waits for its reply.
     *
     * @param {object} request with its `kind`: survey, build, compare, place, views, freeze, show, note or stop
     * @param {number} limitMs how long the reply may take; 0 for no limit
     * @param {{ isStopped?: () => boolean }} [how] `isStopped` ends the wait once the
     *   person has stopped the run
     * @returns {Promise<{ reply: object } | { ended: true } | { timedOut: true } | { unreadable: string } | { interrupted: true }>}
     */
    async send(request, limitMs, { isStopped } = {}) {
      count += 1;
      writeWhole(path.join(folder, `request-${count}.json`), request, io.fs);
      const answer = await waitForReport({
        reportFile: path.join(folder, `reply-${count}.json`),
        rhino,
        timeoutMs: limitMs,
        fs: io.fs,
        pollMs: io.pollMs,
        isStopped,
      });
      if (answer.report) return { reply: answer.report };
      if (answer.notStarted) return { ended: true };
      return answer;
    },

    /**
     * Ends the talk. With `close` Rhino is closed, and stopped by its process id when it
     * does not end by itself; without it Rhino stays open and shows the model `open`
     * names. The mailbox is removed either way.
     *
     * @param {{ close: boolean, open?: string }} how
     * @returns {Promise<{ answered: boolean, closed: boolean }>}
     */
    async stop({ close, open }) {
      if (over) return { answered: false, closed: rhino.hasEnded() };
      let answered = false;
      if (!rhino.hasEnded()) {
        const answer = await session.send({ kind: 'stop', close, ...(open ? { open } : {}) }, STOP_WAIT_MS);
        answered = answer.reply !== undefined;
      }
      let closed = rhino.hasEnded();
      if (close && !closed) {
        closed = await waitForEnd(rhino, io.closeWaitMs ?? CLOSE_WAIT_MS, io.pollMs);
        if (!closed) {
          // The Rhino that is stopped here is the one this call started, by its process id.
          stopProcess(rhino.pid, io.platform);
          closed = true;
        }
      }
      session.end();
      return { answered, closed };
    },

    /**
     * Stops the Rhino of this talk by its process id, and removes the mailbox. For a
     * request that got no reply in time, when Rhino is not to stay open.
     */
    kill() {
      if (!rhino.hasEnded()) stopProcess(rhino.pid, io.platform);
      session.end();
    },

    /** Removes the mailbox. A script that still runs ends when it sees the folder gone. */
    end() {
      if (over) return;
      over = true;
      try {
        io.fs.rmSync(folder, { recursive: true, force: true });
      } catch {
        // A folder that stays behind in the temporary folder harms nothing.
      }
    },

    hasEnded: () => rhino.hasEnded(),
  };
  return session;
}

// Writes a JSON file beside its name and renames it, so the script never reads half a file.
function writeWhole(file, value, fs) {
  fs.writeFileSync(`${file}.part`, `${JSON.stringify(value, null, 1)}\n`, 'utf8');
  fs.renameSync(`${file}.part`, file);
}

/**
 * @typedef {object} Session
 * @property {string} folder the mailbox
 * @property {{ line: string }} command the command Rhino was started with
 * @property {number | undefined} pid the process id of the Rhino that was started
 * @property {object | null} ready what the script said when it started
 * @property {object | null} problem why the script never got ready
 * @property {Function} send
 * @property {Function} stop
 * @property {Function} kill
 * @property {Function} end
 * @property {() => boolean} hasEnded
 */
