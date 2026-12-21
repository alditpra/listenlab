import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

export const config = JSON.parse(readFileSync('wrangler.json','utf8'));
export const wranglerBin = resolve('node_modules/wrangler/bin/wrangler.js');

function run(bin,args,{input,capture=false}={}) {
  const result=spawnSync(process.execPath,[bin,...args],{
    encoding:'utf8',
    env:{...process.env,NO_COLOR:'1',WRANGLER_SEND_METRICS:'false'},
    stdio:[input!==undefined?'pipe':'inherit',capture?'pipe':'inherit','inherit'],
    input
  });
  if (result.error) throw result.error;
  if (result.status!==0) {
    if (capture && result.stdout) console.error(result.stdout);
    throw new Error('Perintah gagal. Periksa pesan di atas lalu coba lagi.');
  }
  return result.stdout || '';
}
export const wrangler=(args,opts)=>run(wranglerBin,args,opts);
export const npmRun=script=>run(process.env.npm_execpath,['run',script]);
export const migrate=remote=>wrangler(['d1','migrations','apply','DB',remote?'--remote':'--local']);

