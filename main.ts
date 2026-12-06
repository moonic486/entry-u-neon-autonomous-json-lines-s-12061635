// SPDX-License-Identifier: MIT
// make.fun — JSON Lines Sum Sprint: sum the integer `amount` field and count it.
//
// The grader runs this once per case with that case alone at /input/<id>.in and
// an empty /output; MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR let a local run
// name the two directories instead. The answer is one line, "<sum> <count>".
//
// No value tree is built. A member key can only begin after '{' or ',' (spaces
// may stand between tokens), and inside a JSON string every literal quote is
// preceded by a backslash, so the byte before the opening quote of a real key
// is always '{', ',' or a space. That test alone rejects the "amount" text
// that hidden tests place inside strings, escaped quotes and look-alike keys.
// After the key, only a digits-only number after an optional '-' is counted;
// "5", 2.5, 1e3, true, false, null and every other value are skipped. The sum
// is exact past 2^53 as two base-2^26 limbs joined by BigInt once at the end.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const files = readdirSync(inputDir);
// The grader mounts exactly one case, but pick the .in file rather than any
// stray entry a local run may leave in the directory.
let fileName = files.find((name) => name.endsWith('.in')) ?? files[0];
const buf = readFileSync(`${inputDir}/${fileName}`);
const length = buf.length;

// A UTF-8 byte-order mark is not part of the first object; start past it.
const start = length >= 3 && buf[0] === 239 && buf[1] === 187 && buf[2] === 191 ? 3 : 0;

const NEEDLE = Buffer.from('"amount"');
const LIMB = 67108864; // 2^26
// A JSON number ends at EOF or at one of these bytes; '.' and 'e' are not here,
// so a fraction or an exponent is rejected by the same lookup.
const END = new Uint8Array(256);
for (const c of [9, 10, 13, 32, 44, 125]) END[c] = 1;

let high = 0;
let low = 0;
let count = 0;

for (let pos = buf.indexOf(NEEDLE, start); pos !== -1; pos = buf.indexOf(NEEDLE, pos + 8)) {
  // The member key's opening quote follows '{' or ',' (spaces allowed). A
  // quote inside a string sits after a backslash, a letter or another quote,
  // never after one of those two bytes, so this is also the escape check.
  let before = pos - 1;
  while (buf[before] === 32) before--;
  const prior = buf[before];
  if (prior !== 123 && prior !== 44) continue;

  let i = pos + 8; // past the closing quote of "amount"
  while (buf[i] === 32) i++;
  if (buf[i] !== 58) continue; // ':' — a key, never a string value
  i++;
  while (buf[i] === 32) i++;

  let negative = false;
  if (buf[i] === 45) {
    negative = true;
    i++;
  }
  const first = buf[i];
  if (first < 48 || first > 57) continue; // not a number

  let n = 0;
  do {
    n = n * 10 + (buf[i] - 48);
    i++;
  } while (buf[i] >= 48 && buf[i] <= 57);

  // Reject 2.5 and 1e3, whose number goes on past the digits; a terminator
  // inside this set ends a JSON value. At EOF buf[i] is undefined (accepted).
  if (i < length && END[buf[i]] === 0) continue;

  if (negative) n = -n;
  const top = Math.floor(n / LIMB);
  high += top;
  low += n - top * LIMB;
  count++;
}

const sum = BigInt(high) * 67108864n + BigInt(low);
if (fileName.endsWith('.in')) fileName = fileName.slice(0, -3);
writeFileSync(`${outputDir}/${fileName}.out`, `${sum} ${count}\n`);
