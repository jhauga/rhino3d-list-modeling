// Stands in for Rhino in the tests of --run. The command starts it with Node in place of
// Rhino when _LIST_MODELING_RHINO names this file. It does what the script inside Rhino
// does: it reads the request, and writes a report.
//
// It acts only when _LIST_MODELING_RUN_REQUEST is set. Started with nothing, which is
// what a bare `node --test` does with every file under a test folder, it ends at once.
//
//   _LIST_MODELING_RUN_REQUEST         the request file; the command sets it
//   _LIST_MODELING_FAKE_RHINO          how to answer:
//       saved           the list ran and the model was saved (the default); a small file
//                       is written where the model goes
//       plugin-missing  the plugin is not installed
//       old-plugin      the plugin has no SaveModelAs
//       run-errors      the list ran with errors, so nothing was saved
//       save-failed     the list ran and the save did not work
//       script-failed   the script itself failed, with a traceback as the problem
//       saved-no-file   reports a saved model and writes none
//       bad-report      writes a report that is not JSON
//       no-report       ends without a report
//       never           never reports; ends by itself after a while
//   _LIST_MODELING_FAKE_RHINO_RECORD   a JSON file that gets what this was started with:
//                                      its process id, its arguments and the request
//   _LIST_MODELING_FAKE_RHINO_LINGER   how many milliseconds to stay "open" after the
//                                      report when the request does not ask to close
//
// A real Rhino stays open until a person closes it. This one always ends by itself, so a
// test never leaves a process behind.

import fs from 'node:fs';

const OLD_PLUGIN_PROBLEM = 'The List Modeling plugin in Rhino is older than this command.';

// The longest this ever stays alive.
const LONGEST_MS = 20000;

const requestFile = process.env._LIST_MODELING_RUN_REQUEST;
if (requestFile !== undefined) main(requestFile, process.env._LIST_MODELING_FAKE_RHINO || 'saved');
else if (process.env._LIST_MODELING_FAKE_RHINO_RECORD && process.argv.length > 2) {
  // A plain start, as the command opens a saved model for the person: what it was started
  // with goes beside the record, and it ends at once.
  fs.writeFileSync(`${process.env._LIST_MODELING_FAKE_RHINO_RECORD}.plain.json`, JSON.stringify({ argv: process.argv.slice(2) }, null, 1));
}

function main(file, mode) {
  const recordFile = process.env._LIST_MODELING_FAKE_RHINO_RECORD;
  const linger = Number(process.env._LIST_MODELING_FAKE_RHINO_LINGER || 0);

  const request = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (recordFile) {
    fs.writeFileSync(recordFile, JSON.stringify({ pid: process.pid, argv: process.argv.slice(2), request, requestFile: file, mode }, null, 1));
  }

  const summary = 'Source: bracket.md\nObjects added: 2';
  const report = { done: true, pluginFound: true, pluginVersion: '0.0.0-fake', ran: false, summary: '', saved: false, model: request.model, problem: '' };

  const stay = (ms) => setTimeout(() => process.exit(0), Math.min(ms, LONGEST_MS));
  const write = (text) => {
    // Beside its name first and then renamed, as the script in Rhino does it.
    fs.writeFileSync(`${request.report}.part`, text);
    fs.renameSync(`${request.report}.part`, request.report);
  };

  if (mode === 'no-report') return;
  if (mode === 'never') {
    stay(LONGEST_MS);
    return;
  }

  if (mode === 'saved' || mode === 'saved-no-file') {
    Object.assign(report, { ran: true, summary, saved: true });
    if (mode === 'saved') fs.writeFileSync(request.model, 'a model written by the stand-in for Rhino\n');
  } else if (mode === 'plugin-missing') {
    Object.assign(report, { pluginFound: false, pluginVersion: '', problem: 'The List Modeling plugin is not installed in Rhino.' });
  } else if (mode === 'old-plugin') {
    Object.assign(report, { pluginVersion: '0.0.0-alpha.2.1.0', problem: OLD_PLUGIN_PROBLEM });
  } else if (mode === 'run-errors') {
    Object.assign(report, { summary: "Source: bracket.md\nObjects added: 1\n\nErrors:\n  line 12: Part 'Plate' is missing: width." });
  } else if (mode === 'save-failed') {
    Object.assign(report, { ran: true, summary, problem: 'The model could not be saved.' });
  } else if (mode === 'script-failed') {
    Object.assign(report, { problem: 'Traceback (most recent call last):\n  File "run_list.py", line 90, in build\nIOError: the list is gone' });
  }

  if (mode === 'bad-report') write('this is not JSON');
  else write(JSON.stringify(report, null, 1));

  // A request to close ends this at once, and so does a hand-over of a saved model, as the
  // script in Rhino closes it then. Otherwise it stays "open" for as long as asked.
  const handsOver = request.handOver && report.saved;
  if (!request.close && !handsOver && linger > 0) stay(linger);
}
