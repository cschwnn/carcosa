import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { launch } from '../src/lib/server/launch.js';
import { heard } from '../src/lib/server/news.js';
import { add, count, isDevice, publicKey, remove, seal } from '../src/lib/server/push.js';
import { prepareRuntime } from '../src/lib/server/runtime.js';
import { choose } from '../src/lib/server/settings/agents.js';
import { standIn, until } from './standin.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
prepareRuntime();
await standIn();
await choose('claude', true);
const bytes = (text) => Buffer.from(text, 'base64url');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const example = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
assert.equal(
	seal('When I grow up, I want to be a watermelon', example, bytes('DGv6ra1nlYgDCS1FRnbzlw'), bytes('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw')).toString('base64url'),
	'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
);

const phone = createECDH('prime256v1');
phone.generateKeys();
const auth = randomBytes(16);
const device = { endpoint: 'https://push.example/one', keys: { p256dh: phone.getPublicKey('base64url'), auth: auth.toString('base64url') } };

function open(body) {
	const [salt, theirs, sealed] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)];
	const derive = (from, salt, info, length) => Buffer.from(hkdfSync('sha256', from, salt, info, length));
	const shared = derive(phone.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), phone.getPublicKey(), theirs]), 32);
	const cipher = createDecipheriv('aes-128-gcm', derive(shared, salt, 'Content-Encoding: aes128gcm\0', 16), derive(shared, salt, 'Content-Encoding: nonce\0', 12));
	cipher.setAuthTag(sealed.subarray(-16));
	const text = Buffer.concat([cipher.update(sealed.subarray(0, -16)), cipher.final()]);
	assert.equal(text.at(-1), 2);
	return JSON.parse(text.subarray(0, -1));
}

assert.ok(isDevice(device));
for (const bad of [null, {}, { ...device, endpoint: 'http://push.example/one' }, { ...device, keys: { ...device.keys, auth: 'short' } }]) assert.ok(!isDevice(bad));
const key = await publicKey();
assert.equal(await publicKey(), key);
await add(device);
await add(device);
assert.equal(await count(), 1);
assert.equal((await stat(join(homedir(), '.local-chat', 'push.json'))).mode & 0o077, 0);

const got = [];
let status = 201;
globalThis.fetch = async (url, { headers, body }) => {
	const [, said, signature, theirs] = headers.authorization.match(/^vapid t=([\w-]+\.[\w-]+)\.([\w-]+), k=([\w-]+)$/);
	assert.equal(theirs, key);
	const point = bytes(theirs);
	const jwk = { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') };
	assert.ok(verify('sha256', Buffer.from(said), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, bytes(signature)));
	assert.equal(JSON.parse(bytes(said.split('.')[1])).aud, 'https://push.example');
	assert.match(headers.topic, /^[\w-]{1,32}$/);
	got.push({ url, ...open(body) });
	return new Response(null, { status });
};
const start = (text, mode = 'read') => launch({ text, folder: homedir(), mode, choice: { provider: 'claude', model: 'stand-in' } });
const next = () => until(() => got.shift());
const none = async () => (await wait(3500), assert.deepEqual(got, []));

let run = await start('hello');
assert.deepEqual(await next(), { url: device.endpoint, title: 'Claude has replied', body: 'hello', tag: run.id, chat: run.chat });
run = await start('fail');
assert.equal((await next()).title, 'A reply didn’t finish');
run = await start('wait 5000');
await wait(300);
run.stop();
await none();

run = await start('ask', 'ask');
assert.equal((await next()).title, 'Claude needs your go-ahead');
for (const answer of run.questions.values()) answer(true);
assert.equal((await next()).title, 'Claude has replied');
run = await start('ask', 'ask');
await until(() => run.questions.size);
heard('page', true, 0);
for (const answer of run.questions.values()) answer(true);
await run.over;
await wait(20);
heard('page', true, 0);
await none();

run = await start('hello');
await run.over;
heard('page', false, 5000);
assert.equal((await next()).tag, run.id);
heard('page', true, 0);
run = await start('ask', 'ask');
await until(() => run.questions.size);
await wait(20);
heard('page', true, 0);
await none();
heard('page', false, 0);
assert.equal((await next()).title, 'Claude needs your go-ahead');
run.stop();

status = 410;
run = await start('hello');
await next();
await until(async () => (await count()) === 0);
await add(device);
await remove(device.endpoint);
assert.equal(await count(), 0);

process.exit(0);
