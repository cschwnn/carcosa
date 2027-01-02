import assert from 'node:assert/strict';
import { homedir } from 'node:os';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
const { share, shared, unshare } = await import('../src/lib/server/remote/friend.js');
const { load, spentOn } = await import('../src/lib/server/settings/remote.js');
const { allowance, limitsFor, spentBy, USED_UP, within } = await import('../src/lib/server/friend-limits.js');
const { until } = await import('./standin.js');

const HOUR = 3600_000;
let now = { left: 90, resets: Date.now() + 3 * HOUR };
const provider = { name: 'Limited', usage: async () => [{ name: 'h', ...now }, { name: 'w', left: 70, resets: null }], mark: () => JSON.stringify(now) };
const never = new AbortController().signal;
const use = (percent) => (now = { ...now, left: now.left - percent });
const left = async (from = given) => (await allowance(from, 'limited', provider)).left;

await share({ chat: true, providers: ['limited'], hours: 1, most: 10 });
const given = await shared();
assert.equal(await left(), 10);
use(20); // the owner's own
assert.equal(await left(), 10);

await within(given, 'limited', provider, never, async () => void use(4));
await until(async () => (await spentBy(given)) === 4);
assert.equal(await left(), 6);
assert.deepEqual((await limitsFor(given, 'limited', provider, 0)).map(({ name, left }) => [name, left]), [['h', 60], ['w', 70]]);
await until(async () => (await load(spentOn(given)))?.limited.spent === 4);

const long = within(given, 'limited', provider, never, (signal) => {
	use(7);
	return new Promise((resolve) => signal.addEventListener('abort', resolve));
});
await assert.rejects(long, { message: USED_UP });
assert.equal(await left(), 0);

now = { left: 100, resets: now.resets + 5 * HOUR };
assert.equal(await left(), 10);
now = { ...now, left: 3 }; // less than the friend's part
assert.equal((await allowance(given, 'another', provider)).left, 3);

assert.deepEqual((await limitsFor({ id: 'x' }, 'limited', provider, 0))[0].left, 3);
const broken = { name: 'Broken', usage: async () => [] };
await assert.rejects(allowance(given, 'broken', broken));
await assert.rejects(within(given, 'broken', broken, never, () => assert.fail()));
let ran = false;
await within({ id: 'x' }, 'broken', broken, never, async () => (ran = true));
assert.ok(ran);

await unshare();
await until(async () => (await load(spentOn(given))) === null); // also what was still being written
process.exit(0);
