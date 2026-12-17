/*
  Assembles the changelog.d fragments, and cuts them into CHANGELOG.md.

    node scripts/changelog.mjs              prints what the next section says
    node scripts/changelog.mjs cut 0.2.0    writes it as `## 0.2.0`, deletes the fragments
*/
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';

const fragmentsDir = new URL('../changelog.d/', import.meta.url);
const changelogFile = new URL('../CHANGELOG.md', import.meta.url);

function fail(message) {
  console.error(message);
  process.exit(1);
}

const fragments = () =>
  readdirSync(fragmentsDir)
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .sort();

// List items one per line, anything else a paragraph of its own.
function join(chunks) {
  return chunks.reduce(
    (text, chunk) => (text ? text + (/^[-*] /.test(chunk) ? '\n' : '\n\n') + chunk : chunk),
    '',
  );
}

// The section the fragments make, with their `###` groups merged by name.
function assemble() {
  const groups = new Map([['', []]]);
  for (const name of fragments()) {
    let group = '';
    let lines = [];
    const flush = () => {
      const chunk = lines.join('\n').replace(/^\n+|\n+$/g, '');
      if (chunk) groups.set(group, [...(groups.get(group) ?? []), chunk]);
    };
    for (const line of readFileSync(new URL(name, fragmentsDir), 'utf8').split('\n')) {
      if (line.startsWith('## ')) fail(`${name} has a '##' heading, which would end the section`);
      const named = line.match(/^### +(.+?)\s*$/);
      if (named) {
        flush();
        group = named[1];
        lines = [];
      } else {
        lines.push(line);
      }
    }
    flush();
  }
  return [...groups]
    .filter(([, chunks]) => chunks.length)
    .map(([group, chunks]) => (group ? `### ${group}\n\n${join(chunks)}` : join(chunks)))
    .join('\n\n');
}

function unreleased() {
  const body = assemble();
  if (!body) {
    fail('changelog.d has no entries. Add one in the pull request that makes a change.');
  }
  return body;
}

const [command, argument] = process.argv.slice(2);
if (command === 'cut') {
  const version = (argument ?? '').replace(/^v/, '');
  if (!version) fail('usage: node scripts/changelog.mjs cut <version>');
  const text = readFileSync(changelogFile, 'utf8');
  if (text.split('\n').some((line) => line.trim() === `## ${version}`)) {
    fail(`CHANGELOG.md already has a section for ${version}. Edit it there.`);
  }
  const body = unreleased();
  const first = text.search(/^## /m);
  const at = first < 0 ? text.length : first;
  writeFileSync(changelogFile, `${text.slice(0, at)}## ${version}\n\n${body}\n\n${text.slice(at)}`);
  for (const name of fragments()) unlinkSync(new URL(name, fragmentsDir));
  console.log(`cut ## ${version}`);
} else if (command) {
  fail(`unknown command ${command}`);
} else {
  console.log(unreleased());
}
