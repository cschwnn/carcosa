import { newCode } from '../src/lib/server/access.js';

const code = await newCode();
console.log('Paste this code in Carcosa on this computer within five minutes.');
console.log(code);
