#!/usr/bin/env node
// The command. It reads the arguments, runs the tool and sets the exit code.

import { run } from '../src/run.mjs';

process.exitCode = await run(process.argv.slice(2));
