import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
const { share, shared, unshare } = await import('../src/lib/server/remote/friend.js');
const { drop, keep, owned, owns } = await import('../src/lib/server/friend-pictures.js');
const { asInput, find, store, TEMPORARY } = await import('../src/lib/server/files.js');
const { GET } = await import('../src/routes/api/friend/files/[id]/+server.js');
assert.ok(TEMPORARY.startsWith(tmpdir()));

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const request = (...files) => {
	const body = new FormData();
	for (const [name, bytes] of files) body.append('files', new File([bytes], name));
	return new Request('http://localhost/', { method: 'POST', body });
};

await share({ chat: true, providers: [], hours: 1 });
const now = await shared();
const [one, two] = await keep(now, request(['../../shot.pdf', PNG], ['b.png', PNG]));
assert.deepEqual([one.name, one.image, two.name], ['shot.png', true, 'b.png']);
assert.ok((await find(one.id)).path.startsWith(join(TEMPORARY, one.id)));

for (const [name, bytes] of [['page.png', '<script>'], ['a.pdf', '%PDF-1.4'], ['empty.png', '']]) await assert.rejects(keep(now, request(['fine.png', PNG], [name, bytes])), { status: 415 });
await assert.rejects(keep(now, request()), { status: 400 });
await assert.rejects(keep(now, request(...Array.from({ length: 11 }, () => ['a.png', PNG]))), { status: 413 });
await assert.rejects(keep(now, request(['big.png', Buffer.concat([PNG, Buffer.alloc(21 * 1024 * 1024)])])), { status: 413 });
await assert.rejects(keep(now, new Request('http://localhost/', { method: 'POST', body: 'x' })), { status: 400 });

const mine = [await store(new File([PNG], 'owner.png'), true), await store(new File([PNG], 'owner.png'), false)].map(({ id }) => id);
for (const id of [...mine, '..', `${one.id}/../${mine[0]}`, null]) assert.equal(await owns(now, id), false);
assert.equal(await owns({ id: crypto.randomUUID() }, one.id), false);
assert.equal(await owns({}, one.id), false);
assert.deepEqual(await owned(now, [one.id, ...mine]), [one.id]);
const see = (id) => GET({ params: { id }, url: new URL('http://localhost/x'), locals: { share: now } });
assert.equal((await see(one.id)).headers.get('content-type'), 'image/png');
for (const id of mine) await assert.rejects(see(id), { status: 404 });

const earlier = [{ text: 'Before', reply: 'Yes', files: [two.id] }];
const shut = await asInput('Look', [one.id], earlier, '', true);
assert.deepEqual(shut.files.map(({ name }) => name), ['b.png', 'shot.png']);
assert.ok(shut.words.includes('shot.png') && shut.words.includes('b.png') && !shut.words.includes(TEMPORARY));
const open = await asInput('Look', [one.id], earlier);
assert.deepEqual(open.files.map(({ name }) => name), ['shot.png']);
assert.ok(open.words.includes(`- ${(await find(one.id)).path}`));

await drop(now, [two.id, ...mine]);
assert.equal(await find(two.id), null);
await unshare();
assert.equal(await find(one.id), null);
for (const id of mine) assert.ok(await find(id));
assert.ok(existsSync(TEMPORARY));
process.exit(0);
