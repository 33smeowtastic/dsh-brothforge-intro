// Keep the offline installer, archive and settings API on the same release.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const base = new URL('./dist/workshop-shell/', import.meta.url);
const read = name => readFileSync(new URL(name, base));
const archive = read('workshop-shell.tgz');
const member = name => execFileSync('tar', ['-xOf', '-', 'package/' + name], {input:archive, windowsHide:true});
const release = JSON.parse(read('release.json'));
const shell = JSON.parse(member('package.json'));
const plugin = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)));
assert.equal(shell.name, '@brothforge/workshop-shell');
assert.equal(shell.version, '1.1.0');
assert.equal(shell.engines.dsh, plugin.engines.dsh);
assert.deepEqual(release, {version:shell.version, sha256:createHash('sha256').update(archive).digest('hex')});
assert.ok(read('activate.js').equals(member('dist/shell-activator.js')), 'Mismatched Workshop Shell activator');
