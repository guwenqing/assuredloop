// al-v4 record <name> signoff (#175).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DAY, STAMP, WORDS_FILE, al, appendSection, assertSnapshot, editRecord, editRequest, exists, move, newRequest, ok, organized,
  index, project, read, record, refused, req, sectionNow, sha, show, signedText, writesNothing,
} from './helpers/project.js';
import { outsideOk } from './helpers/as-78.js';

const R1 = req('R1', 'Monthly CSV download', 'A user MUST be able to download one month as one CSV file.', [WORDS_FILE]);
const R2 = req('R2', 'An email link that expires', 'The link MUST stop working after a short time.', [WORDS_FILE]);
const SECTION = organized([R1, R2], { tail: '\nOut: tax reports.\n' });
const SOURCE = 'email from the owner, 2026-05-04';
const WORDS = 'Yes, sign it';

function drafted(t, section = SECTION) {
  const dir = project(t);
  newRequest(dir, 'inv');
  appendSection(dir, 'inv', section);
  return dir;
}

const signedOffLines = (dir) => read(dir, 'requests/inv/request.md').split('\n').filter((l) => l.startsWith('Signed off:'));
const lastLine = (dir) => read(dir, 'requests/inv/request.md').trimEnd().split('\n').at(-1);

test('signoff --yes appends versions, writes the snapshot, the S1 entry and the Signed off line', (t) => {
  const dir = drafted(t);
  const signed = signedText(SECTION);
  assert.ok(!signed.includes('<!--'), 'the test text has no marker left');
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);

  const rec = record(dir, 'inv');
  assert.deepEqual(rec.requirements, [
    { id: 'R1', version: 1, sha256: R1.sha256, title: R1.title },
    { id: 'R2', version: 1, sha256: R2.sha256, title: R2.title },
  ], 'signoff appends the versions without an index');
  assertSnapshot(read(dir, `requests/inv/origin/${DAY}-signoff.md`),
    { source: SOURCE, text: signed, fetched: STAMP, signoff: true, words: WORDS });
  assert.deepEqual(rec.signoff, [{
    id: 'S1',
    file: `${DAY}-signoff.md`,
    sha256: sha(signed),
    signed: STAMP,
    source: SOURCE,
    words: WORDS,
    covers: [
      { id: 'R1', version: 1, sha256: R1.sha256 },
      { id: 'R2', version: 1, sha256: R2.sha256 },
    ],
  }]);
  assert.deepEqual(signedOffLines(dir), [`Signed off: ${DAY} owner, origin/${DAY}-signoff.md`]);
  assert.equal(lastLine(dir), `Signed off: ${DAY} owner, origin/${DAY}-signoff.md`, 'at the end of the organized section');
});

test('signoff without --yes prints the text to sign and writes nothing', (t) => {
  const dir = drafted(t);
  const r = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS]);
  assert.ok(r.stdout.includes('### R1 Monthly CSV download'), r.stdout);
  assert.ok(r.stdout.includes('### R2 An email link that expires'), r.stdout);
});

test('nothing to sign when the latest sign-off covers the same requirements and the same signed text', (t) => {
  const dir = drafted(t);
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  let r = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  assert.match(r.stdout, /nothing to sign/);
  r = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS]);
  assert.match(r.stdout, /nothing to sign/);

  // A from: marker is no part of the signed text nor of a requirement's text.
  editRequest(dir, 'inv', `<!-- R2 from:${WORDS_FILE} -->`, '<!-- R2 -->');
  r = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  assert.match(r.stdout, /nothing to sign/);
});

test('a changed requirement is signed again: S2, a -2 file, the new version covered, one Signed off line', (t) => {
  const dir = drafted(t);
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  const s1 = record(dir, 'inv').signoff[0];

  const R2b = req('R2', R2.title, 'The link MUST stop working after 30 minutes.', [WORDS_FILE]);
  editRequest(dir, 'inv', R2.text, R2b.text);
  const signed = signedText(sectionNow(dir, 'inv'));
  assert.ok(!signed.includes('Signed off:'));
  ok(dir, ['record', 'inv', 'signoff', '--source', 'call with the owner', '--words', WORDS, '--yes']);

  const rec = record(dir, 'inv');
  assert.deepEqual(rec.requirements.at(-1), { id: 'R2', version: 2, sha256: R2b.sha256, title: R2.title });
  assert.equal(rec.requirements.length, 3);
  assert.deepEqual(rec.signoff[0], s1, 'S1 is never changed');
  assert.deepEqual(rec.signoff[1], {
    id: 'S2',
    file: `${DAY}-signoff-2.md`,
    sha256: sha(signed),
    signed: STAMP,
    source: 'call with the owner',
    words: WORDS,
    covers: [
      { id: 'R1', version: 1, sha256: R1.sha256 },
      { id: 'R2', version: 2, sha256: R2b.sha256 },
    ],
  });
  assertSnapshot(read(dir, `requests/inv/origin/${DAY}-signoff-2.md`),
    { source: 'call with the owner', text: signed, fetched: STAMP, signoff: true, words: WORDS });
  assert.deepEqual(signedOffLines(dir), [`Signed off: ${DAY} owner, origin/${DAY}-signoff-2.md`],
    'the new line replaces the earlier one');
});

test('a change to the intro or an Out: line only needs a new sign-off with the same covers', (t) => {
  const dir = drafted(t);
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  editRequest(dir, 'inv', 'Out: tax reports.', 'Out: tax reports and VAT.');
  const signed = signedText(sectionNow(dir, 'inv'));
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  const rec = record(dir, 'inv');
  assert.equal(rec.signoff.length, 2);
  assert.equal(rec.signoff[1].sha256, sha(signed));
  assert.deepEqual(rec.signoff[1].covers, rec.signoff[0].covers);
  assert.equal(rec.requirements.length, 2, 'no requirement changed');
});

test('signoff records --words, --presented and --transcribed-by when given', (t) => {
  const dir = drafted(t);
  const words = 'Yes, that is what I want';
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', words,
    '--presented', 'https://example.com/pr/1', '--transcribed-by', 'agent-7', '--yes']);
  const s = record(dir, 'inv').signoff[0];
  assert.equal(s.words, words);
  assert.equal(s.presented, 'https://example.com/pr/1');
  assert.equal(s.transcribed_by, 'agent-7');
  assertSnapshot(read(dir, `requests/inv/origin/${DAY}-signoff.md`),
    { source: SOURCE, text: signedText(SECTION), fetched: STAMP, signoff: true, words });
});

test('the S number is 1 + the highest S number in the record', (t) => {
  const dir = drafted(t);
  editRecord(dir, 'inv', (rec) => {
    rec.signoff.push({ id: 'S3', file: 'imported.md', sha256: '0'.repeat(64), signed: '2026-01-01T00:00Z', source: 'import', covers: [] });
  });
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  const rec = record(dir, 'inv');
  assert.deepEqual(rec.signoff.map((s) => s.id), ['S3', 'S4']);
  assert.equal(rec.signoff[1].file, `${DAY}-signoff.md`);
});

test('signoff of an organized question covers Q1', (t) => {
  const dir = project(t);
  newRequest(dir, 'spike-a', 'Can we sign links?\n', ['--tier', 'S']);
  const Q1 = req('Q1', 'Signed links', 'Can a signed link replace the token table?');
  const section = organized([Q1], { heading: '## Organized question' });
  appendSection(dir, 'spike-a', section);
  ok(dir, ['record', 'spike-a', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  const s = record(dir, 'spike-a').signoff[0];
  assert.deepEqual(s.covers, [{ id: 'Q1', version: 1, sha256: Q1.sha256 }]);
  assert.equal(s.sha256, sha(signedText(section)));
});

test('signoff refuses no --source, no organized section and an archived request', (t) => {
  const dir = drafted(t);
  refused(dir, ['record', 'inv', 'signoff', '--words', WORDS, '--yes']);

  newRequest(dir, 'bare');
  refused(dir, ['record', 'bare', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);

  move(dir, 'requests/inv', 'requests/archive/inv');
  refused(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
});

test('a requirement changed and changed back is a new version, and that version is signed again', (t) => {
  const dir = drafted(t);
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  const R1b = req('R1', R1.title, 'A user MUST be able to download one year as one CSV file.', [WORDS_FILE]);
  editRequest(dir, 'inv', R1.text, R1b.text);
  index(dir);
  editRequest(dir, 'inv', R1b.text, R1.text);
  index(dir);
  assert.deepEqual(record(dir, 'inv').requirements.filter((v) => v.id === 'R1').map((v) => [v.version, v.sha256]),
    [[1, R1.sha256], [2, R1b.sha256], [3, R1.sha256]]);

  const r = ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  assert.doesNotMatch(r.stdout, /nothing to sign/);
  const rec = record(dir, 'inv');
  assert.deepEqual(rec.signoff.map((s) => s.id), ['S1', 'S2']);
  assert.equal(rec.signoff[1].file, `${DAY}-signoff-2.md`);
  assert.deepEqual(rec.signoff[1].covers, [
    { id: 'R1', version: 3, sha256: R1.sha256 },
    { id: 'R2', version: 1, sha256: R2.sha256 },
  ]);
  assert.equal(rec.requirements.length, 4, 'signoff adds no version: the text is version 3');
});

// D10 (#238, from R3 / DES-89): a sign-off is valid only when it records
// signed and the owner's words, so the write with --yes refuses without
// --words. Like a missing --source, the refusal comes before the request is
// read. An empty --words "" is no words: it refuses. D10 covers only the write
// with --yes: the preview without --yes writes nothing, so it needs no words
// and no --source (#133, test/signoff-preview-133.test.js).
const nextLine = (r) => r.stdout.split('\n').find((l) => l.startsWith('Next'));

function refusesWords(dir, args) {
  const r = refused(dir, args);
  const alLine = r.stdout.split('\n').find((l) => l.startsWith('al: '));
  assert.match(alLine, /--words/, `the refusal names --words\n${r.stdout}`);
  assert.match(nextLine(r) ?? '', /--words/, `Next says to pass the owner's words with --words\n${r.stdout}`);
  return r;
}

test('D10: signoff --yes refuses without --words and writes nothing; the preview without --words shows the text (#133)', (t) => {
  const dir = drafted(t);
  refusesWords(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--yes']);
  const preview = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE]);
  assert.ok(preview.stdout.includes('### R1 Monthly CSV download'), preview.stdout);
  assert.ok(!exists(dir, `requests/inv/origin/${DAY}-signoff.md`), 'no sign-off snapshot');
  assert.deepEqual(record(dir, 'inv').signoff ?? [], [], 'no sign-off entry');
  assert.deepEqual(signedOffLines(dir), [], 'no Signed off line');
});

test('D10: with --yes, an empty --words is no words and refuses; the preview with it shows the text (#133)', (t) => {
  const dir = drafted(t);
  refusesWords(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', '', '--yes']);
  const preview = writesNothing(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', '']);
  assert.ok(preview.stdout.includes('### R1 Monthly CSV download'), preview.stdout);
});

test('D10: with --yes, a missing --words refuses before the request is read; the preview reads the request (#133)', (t) => {
  const dir = project(t);
  refusesWords(dir, ['record', 'no-such-request', 'signoff', '--source', SOURCE, '--yes']);
  const preview = refused(dir, ['record', 'no-such-request', 'signoff', '--source', SOURCE]);
  assert.match(preview.stdout, /^al: no request named no-such-request/m, preview.stdout);
});

test('D10: with --words, the sign-off records the words and al check calls the requirements signed', (t) => {
  const dir = drafted(t);
  ok(dir, ['record', 'inv', 'signoff', '--source', SOURCE, '--words', WORDS, '--yes']);
  const s = record(dir, 'inv').signoff[0];
  assert.equal(s.words, WORDS);
  assert.equal(s.signed, STAMP);
  const r = al(dir, ['check']);
  assert.equal(r.code, 0, show(r));
  assert.deepEqual(outsideOk(r.stdout, 'unsigned-requirement'), [], r.stdout); // #78: the ok line names it
});
