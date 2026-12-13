// Makes the test model that is kept in the repository from the one Rhino saved.
//
// A file saved by Rhino holds more than the model: who edited it last, where the plug-ins
// of that machine are, and more of the kind. None of that belongs in a repository. This
// copies only the settings, the layers, the groups and the objects into a new file made by
// rhino3dm. The display meshes are part of the objects, so they come along.
//
//   node make-clean-copy.mjs shapes-raw.3dm shapes.3dm
//
// Started without two file names, which is what a bare `node --test` does with every file
// under a test folder, it does nothing.

import fs from 'node:fs';

const [source, target] = process.argv.slice(2);
if (source !== undefined && target !== undefined) await copy(source, target);

async function copy(from, to) {
  const rhino = await (await import('rhino3dm')).default();
  const original = rhino.File3dm.fromByteArray(new Uint8Array(fs.readFileSync(from)));
  const clean = new rhino.File3dm();

  clean.settings.modelUnitSystem = original.settings.modelUnitSystem;
  clean.settings.modelAbsoluteTolerance = original.settings.modelAbsoluteTolerance;
  clean.settings.modelAngleToleranceDegrees = original.settings.modelAngleToleranceDegrees;

  // In the order of the original, so the layer index of every object still fits.
  for (let index = 0; index < original.layers.count; index += 1) clean.layers.add(original.layers.get(index));
  for (let index = 0; index < original.allGroups.count; index += 1) clean.allGroups.add(original.allGroups.get(index));
  let objects = 0;
  for (const entry of original.objects) {
    clean.objects.add(entry.geometry, entry.attributes);
    objects += 1;
  }

  fs.writeFileSync(to, Buffer.from(clean.toByteArray()));
  process.stdout.write(`${to}: ${original.layers.count} layers, ${original.allGroups.count} groups, ${objects} objects\n`);
}
