// SPDX-License-Identifier: MIT
// make.fun — JSON Lines Sum Sprint: sum the integer `amount` field and count it.
//
// One run per test case: that case is the only file at /input/<id>.in (or the
// directory MAKEFUN_INPUT_DIR names when a local dev run sets it), and the one
// line "<sum> <count>" goes to /output/<id>.out (MAKEFUN_OUTPUT_DIR locally).
//
// The parser never builds a value tree. It finds each `"amount"` byte sequence,
// skips one that an odd run of backslashes escapes (that one sits inside a
// string), and accepts the bytes as a key only when the next non-space byte is
// ':' and the value is a digits-only number after an optional '-'. Everything
// else — "5", 2.5, 1e3, true, false, null, look-alike keys, and text inside
// strings — is skipped. The sum stays exact past 2^53 by keeping it as two
// limbs (high multiples of 2^26 and a low remainder) and joining them once.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const fileName = readdirSync(inputDir)[0];
const buf = readFileSync(`${inputDir}/${fileName}`);

const NEEDLE = Buffer.from('"amount"');
const LIMB = 67108864; // 2^26
let high = 0;
let low = 0;
let count = 0;

for (let pos = buf.indexOf(NEEDLE); pos !== -1; pos = buf.indexOf(NEEDLE, pos + 1)) {
  // A quote escaped by an odd run of backslashes is a quote inside a string.
  let j = pos - 1;
  let escapes = 0;
  while (j >= 0 && buf[j] === 92) {
    escapes++;
    j--;
  }
  if (escapes & 1) continue;

  // A member key opens after '{' or ',' (spaces may stand between tokens);
  // any other byte before the quote means it is not a key of this object.
  let before = pos - 1;
  while (before >= 0 && buf[before] === 32) before--;
  if (buf[before] !== 123 && buf[before] !== 44) continue;

  let i = pos + 8; // past the closing quote of "amount"
  while (buf[i] === 32) i++; // spaces between tokens
  if (buf[i] !== 58) continue; // ':' — a key, not a string value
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

  // The number must end here: a '.' or 'e'/'E' makes it a non-integer, and any
  // other byte would not be the end of a JSON number.
  const after = buf[i];
  if (after === 46 || after === 101 || after === 69) continue;
  if (i < buf.length && after !== 44 && after !== 125 && after !== 32 && after !== 10 && after !== 13 && after !== 9) continue;

  if (negative) n = -n;
  const top = Math.floor(n / LIMB);
  high += top;
  low += n - top * LIMB;
  count++;
}

const sum = BigInt(high) * 67108864n + BigInt(low);
const id = fileName.endsWith('.in') ? fileName.slice(0, -3) : fileName;
writeFileSync(`${outputDir}/${id}.out`, `${sum} ${count}\n`);
