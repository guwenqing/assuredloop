// #133: `al record <name> signoff` without --yes is a preview. It shows what
// the owner signs and writes nothing, so it needs neither --source nor
// --words: the agent runs it before the owner answers. Its Next line gives
// the full command for the owner's OK. With --yes the command still refuses
// without --source or --words (D10), before it reads the request. The other
// refusals of the preview stay. Written from the issue and the public command
// only; no model is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DAY, INVOICES, WORDS_FILE, al, appendSection, commitAll, exists, git, move, newRequest, ok, organized, project, read,
  record, refused, req, show, write, writeConfig, writesNothing,
} from './helpers/project.js';

const R1 = req('R1', 'Monthly CSV download', 'A user MUST be able to download one month as one CSV file.', [WORDS_FILE]);
const R2 = req('R2', 'An email link that expires', 'The link MUST stop working after a short time.', [WORDS_FILE]);
const SECTION = organized([R1, R2], { tail: '\nOut: tax reports.\n' });
const SOURCE = 'email from the owner, 2026-05-04';
const WORDS = 'Yes, sign it';

function drafted(t, name = 'inv', section = SECTION) {
  const dir = project(t);
  newRequest(dir, name);
  appendSection(dir, name, section);
  return dir;
}

const lines = (r) => r.stdout.split('\n');
const alLine = (r) => lines(r).find((l) => l.startsWith('al: ')) ?? '';
const nextLine = (r) => lines(r).find((l) => l.startsWith('Next')) ?? '';
const signedOffLines = (dir, name = 'inv') => read(dir, `requests/${name}/request.md`).split('\n').filter((l) => l.startsWith('Signed off:'));

// What a preview of `inv` (R1 and R2, never signed) must show. The snapshot
// goes to requests/inv/origin/, or, when the project keeps its originals
// outside (DES-123), to the logical name originals:inv/.
function showsTextToSign(r, snapshot = `requests/inv/origin/${DAY}-signoff.md`) {
  assert.doesNotMatch(r.stdout, /^al: /m, `a preview is no refusal:\n${show(r)}`);
  assert.match(r.stdout, /^To be signed/m, show(r));
  assert.ok(r.stdout.includes('### R1 Monthly CSV download'), show(r));
  assert.ok(r.stdout.includes('A user MUST be able to download one month as one CSV file.'), show(r));
  assert.ok(r.stdout.includes('### R2 An email link that expires'), show(r));
  assert.ok(r.stdout.includes('Out: tax reports.'), show(r));
  assert.ok(lines(r).some((l) => l.startsWith(`Would write ${snapshot}`)), show(r));
}

// --- 1. the preview needs neither --source nor --words

test('#133 1: signoff with no --source, no --words and no --yes shows the text to sign, writes nothing and exits 0', (t) => {
  const dir = drafted(t);
  const r = writesNothing(dir, ['record', 'inv', 'signoff']);
  showsTextToSign(r);
  assert.deepEqual(record(dir, 'inv').signoff ?? [], [], 'no sign-off entry');
  assert.deepEqual(signedOffLines(dir), [], 'no Signed off line');
});

test('#133 1: the preview with no --source and no --words shows the same text as the preview with both', (t) => {
  const dir = drafted(t);
  const withBoth = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS]);
  const without = writesNothing(dir, ['record', 'inv', 'signoff']);
  assert.equal(without.stdout, withBoth.stdout, `${show(without)}\n${show(withBoth)}`);
});

test('#133 1: a preview with only --source shows the text to sign and writes nothing', (t) => {
  const dir = drafted(t);
  const withBoth = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS]);
  const r = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE]);
  showsTextToSign(r);
  assert.equal(r.stdout, withBoth.stdout, `${show(r)}\n${show(withBoth)}`);
});

test('#133 1: a preview with only --words shows the text to sign and writes nothing', (t) => {
  const dir = drafted(t);
  const withBoth = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS]);
  const r = writesNothing(dir, ['record', 'inv', 'signoff', '--words', WORDS]);
  showsTextToSign(r);
  assert.equal(r.stdout, withBoth.stdout, `${show(r)}\n${show(withBoth)}`);
});

test('#133 1: a preview with --source and an empty --words "" shows the text to sign and writes nothing', (t) => {
  const dir = drafted(t);
  const r = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', '']);
  showsTextToSign(r);
});

test('#133 1: a preview with no --source and no --words reads the request: a name that does not exist refuses with "no request named", not with --source or --words', (t) => {
  const dir = project(t);
  for (const args of [[], ['--source', SOURCE]]) {
    const r = refused(dir, ['record', 'no-such-request', 'signoff', ...args]);
    assert.match(alLine(r), /no request named no-such-request/, show(r));
    assert.doesNotMatch(alLine(r), /--source|--words/, show(r));
  }
});

// --- 2. a preview with --source and --words works as now

test('#133 2: a preview with --source and --words shows the text to sign, writes nothing and exits 0', (t) => {
  const dir = drafted(t);
  const r = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS]);
  showsTextToSign(r);
  assert.ok(nextLine(r), `the preview ends with a Next line:\n${show(r)}`);
});

// --- 3. the Next line gives the full command for the owner's OK

function nextGivesFullCommand(r, name) {
  const next = nextLine(r);
  assert.ok(next.includes(`al record ${name} signoff --source <where> --words <their words> --yes`),
    `Next gives the full command with --source, --words and --yes:\n${show(r)}`);
  assert.doesNotMatch(next, /the same command/, `Next no longer says "the same command":\n${show(r)}`);
}

test('#133 3: the Next line of a preview with --source and --words gives the full command for the owner\'s OK', (t) => {
  const dir = drafted(t, 'monthly-csv');
  nextGivesFullCommand(writesNothing(dir, ['record', 'monthly-csv', 'signoff', '--source', SOURCE, '--words', WORDS]), 'monthly-csv');
});

test('#133 3: the Next line of a preview with no --source and no --words gives the full command for the owner\'s OK', (t) => {
  const dir = drafted(t, 'monthly-csv');
  nextGivesFullCommand(writesNothing(dir, ['record', 'monthly-csv', 'signoff']), 'monthly-csv');
});

test('#133 3: the full command in the Next line names the request, so a request of another name gets its own name', (t) => {
  const dir = drafted(t, 'inv');
  const r = writesNothing(dir, ['record', 'inv', 'signoff']);
  nextGivesFullCommand(r, 'inv');
  assert.ok(!nextLine(r).includes('monthly-csv'), show(r));
});

// --- 4. with --yes, the write still refuses without --source or --words (D10)

const SOURCE_MISSING = '--source <where the owner signed> is missing';
const WORDS_MISSING = "--words <the owner's words> is missing";

function refusesSource(dir, args) {
  const r = refused(dir, args);
  assert.ok(alLine(r).includes(SOURCE_MISSING), show(r));
  return r;
}

function refusesWords(dir, args) {
  const r = refused(dir, args);
  assert.ok(alLine(r).includes(WORDS_MISSING), show(r));
  assert.match(nextLine(r), /--words/, `Next says to pass the owner's words with --words:\n${show(r)}`);
  return r;
}

function nothingSigned(dir) {
  assert.ok(!exists(dir, `requests/inv/origin/${DAY}-signoff.md`), 'no sign-off snapshot');
  assert.deepEqual(record(dir, 'inv').signoff ?? [], [], 'no sign-off entry');
  assert.deepEqual(signedOffLines(dir), [], 'no Signed off line');
}

test('#133 4: --yes without --source refuses with the --source text and writes nothing', (t) => {
  const dir = drafted(t);
  refusesSource(dir, ['record', 'inv', 'signoff', '--words', WORDS, '--yes']);
  nothingSigned(dir);
});

test('#133 4: --yes without --words refuses with the --words text, Next names --words, and writes nothing', (t) => {
  const dir = drafted(t);
  refusesWords(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--yes']);
  nothingSigned(dir);
});

test('#133 4: --yes with an empty --words "" refuses with the --words text and writes nothing', (t) => {
  const dir = drafted(t);
  refusesWords(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', '', '--yes']);
  nothingSigned(dir);
});

test('#133 4: --yes with neither --source nor --words refuses and writes nothing', (t) => {
  const dir = drafted(t);
  const r = refused(dir, ['record', 'inv', 'signoff', '--yes']);
  assert.ok(alLine(r).includes(SOURCE_MISSING) || alLine(r).includes(WORDS_MISSING), show(r));
  nothingSigned(dir);
});

test('#133 4: with --yes, a missing --source or --words refuses before the request is read (not "no request named")', (t) => {
  const dir = project(t);
  for (const r of [
    refusesSource(dir, ['record', 'no-such-request', 'signoff', '--words', WORDS, '--yes']),
    refusesWords(dir, ['record', 'no-such-request', 'signoff', '--source', SOURCE, '--yes']),
    refusesWords(dir, ['record', 'no-such-request', 'signoff', '--source', SOURCE, '--words', '', '--yes']),
  ]) {
    assert.doesNotMatch(r.stdout, /no request named/, show(r));
  }
  const r = refused(dir, ['record', 'no-such-request', 'signoff', '--yes']);
  assert.ok(alLine(r).includes(SOURCE_MISSING) || alLine(r).includes(WORDS_MISSING), show(r));
});

test('#133 4 control: --yes with --source and --words writes the sign-off', (t) => {
  const dir = drafted(t);
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  assert.ok(exists(dir, `requests/inv/origin/${DAY}-signoff.md`), 'the sign-off snapshot');
  assert.equal(record(dir, 'inv').signoff.length, 1, 'one sign-off entry');
  assert.equal(signedOffLines(dir).length, 1, 'one Signed off line');
});

// --- 5. the other refusals of the preview stay, also with no --source and no --words

test('#133 5: a preview of an archived request with no --source and no --words refuses because it is archived', (t) => {
  const dir = drafted(t);
  move(dir, 'requests/inv', 'requests/archive/inv');
  const r = refused(dir, ['record', 'inv', 'signoff']);
  assert.match(alLine(r), /archived/, show(r));
  assert.doesNotMatch(alLine(r), /--source|--words/, show(r));
});

test('#133 5: a preview of a request with no organized requirement, with no --source and no --words, refuses because there is nothing organized', (t) => {
  const dir = project(t);
  newRequest(dir, 'bare');
  const r = refused(dir, ['record', 'bare', 'signoff']);
  assert.match(alLine(r), /Organized requirement/, show(r));
  assert.doesNotMatch(alLine(r), /--source|--words/, show(r));
});

test('#133 1/5: with no --source and no --words, a signed request with no change has nothing to sign: exit 0, nothing written', (t) => {
  const dir = drafted(t);
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  const r = writesNothing(dir, ['record', 'inv', 'signoff']);
  assert.match(r.stdout, /nothing to sign/, show(r));
  assert.doesNotMatch(r.stdout, /^To be signed/m, show(r));
  assert.equal(record(dir, 'inv').signoff.length, 1, 'still one sign-off');
});

// DES-123: the original files kept outside the repo. The setup follows
// test/originals-outside-66.test.js: the committed config says
// originals: {outside: assuredloop}; each worker has its own XDG_CONFIG_HOME
// and HOME, with or without a places.yaml line for that name.
const NAME = 'assuredloop';

function tmp(t, prefix) {
  const d = mkdtempSync(join(realpathSync(tmpdir()), prefix));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
}

function worker(t, folder) {
  const xdg = tmp(t, 'al-xdg-');
  if (folder !== undefined) {
    mkdirSync(join(xdg, 'assuredloop'), { recursive: true });
    writeFileSync(join(xdg, 'assuredloop', 'places.yaml'), `${NAME}: ${JSON.stringify(folder)}\n`);
  }
  return { xdg, env: { XDG_CONFIG_HOME: xdg, HOME: xdg } };
}

// A project that keeps its originals outside; `inv` with R1 and R2 made by a
// worker with a place, and committed.
function outsideWorld(t) {
  const place = tmp(t, 'al-place-');
  const withPlace = worker(t, place);
  const noPlace = worker(t);
  const dir = project(t);
  writeConfig(dir, [{ file: 'specs/invoices.md', prefix: 'INV' }], { originals: { outside: NAME } });
  write(dir, 'specs/invoices.md', INVOICES);
  commitAll(dir, 'base');
  git(dir, 'checkout', '-q', '-b', 'feature');
  ok(dir, ['new', 'inv', '--from', '-'], { env: withPlace.env, input: 'The owner wants inv.\n' });
  appendSection(dir, 'inv', SECTION);
  commitAll(dir, 'request inv');
  return { dir, place, withPlace, noPlace };
}

const placeFiles = (place) => (existsSync(join(place, 'inv')) ? readdirSync(join(place, 'inv')).sort() : []);

test('#133 5: originals kept outside (DES-123) and no place set: a preview with no --source and no --words refuses for the place and writes nothing', (t) => {
  const { dir, noPlace } = outsideWorld(t);
  const r = refused(dir, ['record', 'inv', 'signoff'], { env: noPlace.env });
  assert.match(alLine(r), /no place is set/, show(r));
  assert.doesNotMatch(alLine(r), /--source|--words/, show(r));
  assert.ok(!existsSync(join(noPlace.xdg, 'assuredloop')), 'nothing is written to the config folder');
});

test('#133 1: originals kept outside (DES-123) with the place set: a preview with no --source and no --words shows the text and writes nothing, in the repo or in the place', (t) => {
  const { dir, place, withPlace } = outsideWorld(t);
  const before = placeFiles(place);
  const withBoth = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS], { env: withPlace.env });
  const r = writesNothing(dir, ['record', 'inv', 'signoff'], { env: withPlace.env });
  showsTextToSign(r, `originals:inv/${DAY}-signoff.md`);
  assert.equal(r.stdout, withBoth.stdout, `${show(r)}\n${show(withBoth)}`);
  assert.deepEqual(placeFiles(place), before, `the preview writes nothing to the place:\n${show(r)}`);
});

test('#133 5 control: with --source and --words, the preview refusals stay (archived, no organized requirement, no place set)', (t) => {
  const dir = drafted(t);
  newRequest(dir, 'bare');
  assert.match(alLine(refused(dir, ['record', 'bare', 'signoff', '--source', SOURCE, '--words', WORDS])), /Organized requirement/);
  move(dir, 'requests/inv', 'requests/archive/inv');
  assert.match(alLine(refused(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS])), /archived/);

  const w = outsideWorld(t);
  const r = refused(w.dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS], { env: w.noPlace.env });
  assert.match(alLine(r), /no place is set/, show(r));
});
