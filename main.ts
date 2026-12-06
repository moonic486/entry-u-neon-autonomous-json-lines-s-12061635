// SPDX-License-Identifier: MIT
// make.fun — JSON Lines Sum Sprint: sum every integer `amount` field and count it.
//
// The grader mounts one case at /input/<id>.in and an empty /output, runs this
// once, and reads the answer from /output/<id>.out. MAKEFUN_INPUT_DIR and
// MAKEFUN_OUTPUT_DIR let a local run name those directories instead.
//
// No value tree is built. The whole file is scanned for the exact byte sequence
// `"amount"`, and a hit is a member key only when the byte before its opening
// quote is `{` or `,` (spaces may stand between). That one test also rejects
// every `"amount"` text inside a string: a literal quote inside a JSON string
// is always escaped, so it is preceded by a backslash, never by `{` or `,`.
// After the key, only a digits-only number after an optional '-' is counted;
// a string, a fraction, an exponent, true, false, null and every look-alike key
// are skipped. The sum stays exact past 2^53 as two base-2^26 limbs joined once
// at the end with BigInt.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const names = readdirSync(inputDir);
// The grader mounts exactly one case; prefer its .in file over any stray entry
// a local run may have left in the directory.
let caseName = names.find((name) => name.endsWith('.in')) ?? names[0];
const input = readFileSync(`${inputDir}/${caseName}`);
const size = input.length;

const KEY = Buffer.from('"amount"');
const KEY_LEN = KEY.length;

// A JSON number ends at whitespace, a comma or '}'. '.' and 'e' are absent, so
// a fraction or an exponent fails this test like any other non-integer value.
const VALUE_END = new Uint8Array(256);
for (const byte of [9, 10, 13, 32, 44, 125]) VALUE_END[byte] = 1;

// 2^26 limbs keep both partial sums exact in a double even for the 64 MiB bound:
// at most ~5.6M amounts give |low| < 2^52 and |high| < 2^50. Only the final
// join needs BigInt, so the hot loop stays in plain Numbers.
const LIMB = 67108864;
const LIMB_BIG = 67108864n;

let high = 0;
let low = 0;
let count = 0;

// A UTF-8 byte-order mark is not part of the first object; start past it.
let cursor = size >= 3 && input[0] === 239 && input[1] === 187 && input[2] === 191 ? 3 : 0;

while (cursor < size) {
  const hit = input.indexOf(KEY, cursor);
  if (hit === -1) break;
  cursor = hit + KEY_LEN;

  // The member key's opening quote follows '{' or ','; spaces may stand between.
  let before = hit - 1;
  if (before < 0) continue;
  if (input[before] === 32) {
    while (input[before] === 32) before--;
  }
  const lead = input[before];
  if (lead !== 123 && lead !== 44) continue;

  // Compact JSON puts ':' straight after the key; only spaced styles pay for
  // the skip loops, so the common case is one compare.
  let i = hit + KEY_LEN;
  if (input[i] !== 58) {
    while (input[i] === 32) i++;
    if (input[i] !== 58) continue; // ':' — a key, never a string value
  }
  i++;
  if (input[i] === 32) {
    while (input[i] === 32) i++;
  }

  let negative = false;
  if (input[i] === 45) {
    negative = true;
    i++;
  }
  const first = input[i];
  if (first < 48 || first > 57) continue; // not a number

  let n = first - 48;
  i++;
  for (let digit = input[i]; digit >= 48 && digit <= 57; digit = input[i]) {
    n = n * 10 + (digit - 48);
    i++;
  }

  // Reject 2.5 and 1e3, whose number goes on past the digits. At EOF input[i]
  // is undefined, and the VALUE_END lookup is skipped.
  if (i < size && VALUE_END[input[i]] === 0) continue;

  if (negative) n = -n;
  // | 0 truncates toward zero in one int32 op; the signed high/low split is
  // still exact because each magnitude stays far below 2^53.
  const top = (n / LIMB) | 0;
  high += top;
  low += n - top * LIMB;
  count++;
}

const sum = BigInt(high) * LIMB_BIG + BigInt(low);
if (caseName.endsWith('.in')) caseName = caseName.slice(0, -3);
writeFileSync(`${outputDir}/${caseName}.out`, `${sum} ${count}\n`);
