// The script of a resolve run: taking it out of an answer, and the guard that judges it.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GUARD_WORDS, NO_SCRIPT, guardScript, numberedScript, refusedText, takeScript } from '../src/script.mjs';

const SCRIPT = ['def resolve(context):', '    doc = context.master', '    context.say("Moved the wall.")', ''].join('\n');
const fence = (body, mark = 'python') => `\`\`\`${mark}\n${body.replace(/\n$/, '')}\n\`\`\``;

// ---- taking the script out of an answer ------------------------------------------------------

test('an answer that is one Python block gives that block', () => {
  assert.deepEqual(takeScript(fence(SCRIPT)), { script: SCRIPT });
  assert.deepEqual(takeScript(`Here is the script.\n\n${fence(SCRIPT)}\n\nIt moves one wall.`), { script: SCRIPT });
});

test('the mark of the block may be python, py or python3, in any case, with words after it', () => {
  for (const mark of ['python', 'py', 'python3', 'Python', 'PY', 'python title="entry 1"']) {
    assert.deepEqual(takeScript(fence(SCRIPT, mark)), { script: SCRIPT }, mark);
  }
  assert.deepEqual(takeScript(`~~~python\n${SCRIPT}~~~`), { script: SCRIPT });
});

test('among several Python blocks the largest that defines resolve is the script', () => {
  const small = 'def resolve(context):\n    pass\n';
  const helper = 'import math\nprint(math.pi * 2.0 * 3.0 * 4.0 * 5.0 * 6.0 * 7.0 * 8.0 * 9.0 * 10.0 * 11.0 * 12.0)\nprint("a long block that defines nothing")\n';
  const answer = ['First a sketch:', fence(small), 'A helper I did not use:', fence(helper), 'And the script:', fence(SCRIPT), 'Output:', fence('{"ok": true}', 'json')].join('\n\n');
  assert.ok(helper.length > SCRIPT.length);
  assert.deepEqual(takeScript(answer), { script: SCRIPT });
});

test('without a marked block, the largest block without a mark that defines resolve is taken', () => {
  assert.deepEqual(takeScript(`The script:\n\n${fence(SCRIPT, '')}`), { script: SCRIPT });
  // A marked block that defines resolve wins over a larger one without a mark.
  const longer = `${SCRIPT}    context.say("and more")\n    context.say("and more still")\n`;
  assert.deepEqual(takeScript(`${fence(longer, '')}\n\n${fence(SCRIPT)}`), { script: SCRIPT });
});

test('an answer with no fence at all that defines resolve is taken whole', () => {
  assert.deepEqual(takeScript(`\n\n${SCRIPT}\n\n`), { script: SCRIPT });
  assert.deepEqual(takeScript(`import math\n\n${SCRIPT}`), { script: `import math\n\n${SCRIPT}` });
});

test('an answer without a script says so', () => {
  const none = { problem: NO_SCRIPT };
  assert.equal(NO_SCRIPT, 'The answer holds no Python code block that defines resolve(context).');
  assert.deepEqual(takeScript(''), none);
  assert.deepEqual(takeScript('I cannot do this entry: the part is missing.'), none);
  assert.deepEqual(takeScript(fence('def fix(context):\n    pass\n')), none);
  assert.deepEqual(takeScript(fence(SCRIPT, 'text')), none);
  // Prose around a block that defines nothing is no script either.
  assert.deepEqual(takeScript(`def resolve(context) is what you asked for:\n\n${fence('print("hello")')}`), none);
});

test('a script comes back with plain line ends and one final newline', () => {
  const answer = `﻿${fence(`\n\n${SCRIPT}\n\n   `).replace(/\n/g, '\r\n')}`;
  assert.deepEqual(takeScript(answer), { script: SCRIPT });
  assert.doesNotMatch(takeScript(answer).script, /\r/);
});

test('a block that is indented inside the function keeps its indent', () => {
  const nested = 'def resolve(context):\n    def helper(doc):\n        return doc\n    helper(context.master)\n';
  assert.deepEqual(takeScript(fence(nested)), { script: nested });
  // A method named resolve of another object is not the function.
  assert.deepEqual(takeScript(fence('value = thing.resolve(context)\n')), { problem: NO_SCRIPT });
});

// ---- the guard ---------------------------------------------------------------------------------

const inScript = (line) => `def resolve(context):\n    doc = context.master\n${line}\n    context.say("done")\n`;

test('a script that reaches for files, programs or the network is turned down, by the word and its line', () => {
  const cases = [
    ['import os', 'import os'],
    ['import os', 'import os.path'],
    ['import os', 'import math, os'],
    ['import os', 'import math as m, os as system'],
    ['from os', 'from os import path'],
    ['from os', 'from os.path import join'],
    ['subprocess', 'import subprocess'],
    ['subprocess', 'from subprocess import run'],
    ['subprocess', '    subprocess.run(["calc"])'],
    ['socket', 'import socket'],
    ['socket', '    link = socket.socket()'],
    ['shutil', 'import shutil'],
    ['shutil', '    shutil.rmtree("parts")'],
    ['ctypes', 'import ctypes'],
    ['urllib', 'import urllib.request'],
    ['urllib', 'from urllib import request'],
    ['http', 'import http.client'],
    ['http', '    http.client.HTTPSConnection("example.com")'],
    ['requests', 'import requests'],
    ['requests', '    requests.get("https://example.com")'],
    ['importlib', 'import importlib'],
    ['importlib', '    importlib.import_module("os")'],
    ['__import__', '    system = __import__("os")'],
    ['open(', '    text = open("notes.txt").read()'],
    ['open(', '    handle = open ("notes.txt", "w")'],
    ['exec(', '    exec("x = 1")'],
    ['eval(', '    size = eval("1 + 1")'],
    ['System.IO', '    System.IO.File.Delete("mount.3dm")'],
    ['System.IO', 'from System.IO import File'],
    ['System.IO', 'from System import Guid, IO'],
    ['System.Net', '    client = System.Net.WebClient()'],
    ['System.Diagnostics', '    System.Diagnostics.Process.Start("calc")'],
    ['System.Reflection', 'from System.Reflection import Assembly'],
    ['RhinoApp.Exit', '    Rhino.RhinoApp.Exit()'],
    ['RhinoApp.RunScript', '    Rhino.RhinoApp.RunScript("_-Line 0,0,0 1,0,0", False)'],
    ['RhinoDoc.Open', '    other = Rhino.RhinoDoc.OpenHeadless("lid.3dm")'],
    ['RhinoDoc.Open', '    other = Rhino.RhinoDoc.Open("lid.3dm")'],
    ['Write3dmFile', '    doc.Write3dmFile("copy.3dm", Rhino.FileIO.FileWriteOptions())'],
    ['SaveAs', '    context.command(doc, "_-SaveAs copy.3dm")'],
    ['SaveAs', '    doc.SaveAs("copy.3dm")'],
  ];
  for (const [word, line] of cases) {
    assert.deepEqual(guardScript(inScript(line)), { ok: false, word, line: 3 }, line);
  }
  // Every word of the guard is tried above.
  assert.deepEqual([...new Set(cases.map(([word]) => word))].sort(), [...GUARD_WORDS].sort());
});

test('what a model script is made of passes', () => {
  const script = [
    'import math',
    'import Rhino',
    'import System',
    'from System.Collections.Generic import List',
    '',
    'def resolve(context):',
    '    doc = context.master',
    '    # import os would be turned down, but this is a comment: open("x"), exec("y"), SaveAs',
    '    ids = List[System.Guid]()',
    '    color = System.Drawing.Color.FromArgb(40, 80, 120)',
    '    for item in context.objects(doc):',
    '        curve = item.Geometry',
    '        point = curve.PointAt(0.5) if hasattr(curve, "PointAt") else None',
    '    context.command(doc, "_-Point 0,0,0")',
    '    context.say("Cut the pocket for a socket head screw. The entry requests 2-56 threads.")',
    '    context.say("See https://example.com/fits for the open side; http is not used here.")',
    '    context.say("The opening(s) were evaluated: reopen() and execute() are words too.")',
    '    housing = context.look("housing.3dm")',
    '    brep = Rhino.Geometry.Brep.CreateBooleanDifference(a, b, context.tolerance(doc))',
    '    isClosed = brep[0].IsSolid',
    '    doc.Objects.Replace(item.Id, brep[0])',
    '',
  ].join('\n');
  assert.deepEqual(guardScript(script), { ok: true });
  assert.deepEqual(guardScript(''), { ok: true });
});

test('the first word in the script is the one that is told', () => {
  const script = 'import math\nimport shutil\nimport os\n\ndef resolve(context):\n    open("x")\n';
  assert.deepEqual(guardScript(script), { ok: false, word: 'shutil', line: 2 });
  assert.deepEqual(guardScript(script.replace('import shutil\n', '\n')), { ok: false, word: 'import os', line: 3 });
});

test('a # inside a text is no comment, so what follows it on the line is still judged', () => {
  assert.deepEqual(guardScript(inScript('    context.say("part #2"); handle = open("x")')), { ok: false, word: 'open(', line: 3 });
  assert.deepEqual(guardScript(inScript("    note = 'it\\'s # not a comment'; exec('x')")), { ok: false, word: 'exec(', line: 3 });
  assert.deepEqual(guardScript(inScript('    size = 1  # open("x") is only named here')), { ok: true });
});

test('the sentence for a script that was not run names the word and the line', () => {
  assert.equal(refusedText({ word: 'import os', line: 4 }), 'The script was not run: it holds "import os" on line 4, which a resolve script may not use.');
});

// ---- the script with line numbers ------------------------------------------------------------------

test('a script is numbered for a repair round, with the numbers a traceback names', () => {
  assert.equal(numberedScript(SCRIPT), '1 | def resolve(context):\n2 |     doc = context.master\n3 |     context.say("Moved the wall.")');

  const long = Array.from({ length: 12 }, (_, index) => (index === 5 ? '' : `line ${index + 1}`)).join('\r\n');
  const numbered = numberedScript(`${long}\n\n`).split('\n');
  assert.equal(numbered.length, 12);
  assert.equal(numbered[0], ' 1 | line 1');
  assert.equal(numbered[5], ' 6 |');
  assert.equal(numbered[11], '12 | line 12');
});
