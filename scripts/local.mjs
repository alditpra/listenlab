import {randomBytes} from 'node:crypto';
import {existsSync,writeFileSync,readFileSync} from 'node:fs';
import {migrate,npmRun,wrangler} from './commands.mjs';

if (!existsSync('.dev.vars')) {
  const secret = randomBytes(48).toString('base64url');
  writeFileSync('.dev.vars','AUTH_SECRET="' + secret + '"\n',{flag:'wx',mode:0o600});
} else if (!/^AUTH_SECRET\s*=/m.test(readFileSync('.dev.vars','utf8'))) {
  throw new Error('Tambahkan AUTH_SECRET untuk pengembangan lokal ke .dev.vars.');
}
npmRun('build');
migrate(false);
wrangler(['pages','dev','build','--ip','127.0.0.1','--port','8788']);

