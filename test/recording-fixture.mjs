// A short mono WAV for exercising the real media element, only used by tests.
export function wave(seconds=12) {
  const samples=8000*seconds, bytes=Buffer.alloc(44+samples*2);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length-8,4);
  bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16);
  bytes.writeUInt16LE(1,20);
  bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(8000,24);
  bytes.writeUInt32LE(16000,28);
  bytes.writeUInt16LE(2,32);
  bytes.writeUInt16LE(16,34);
  bytes.write('data',36);
  bytes.writeUInt32LE(samples*2,40);
  return bytes;
}

export function recordedSeed(seed) {
  return {...seed,topics:seed.topics.map(t=>({...t,status:'published',audioId:'c8390249-e4fd-4417-aed2-4e909f5b805c',
    audioUrl:'',audioName:'latihan.wav',audioSize:192044,durationSec:12,audioSource:'upload',
    audioPending:false,audioMissing:false}))};
}

export async function mockCatalog(page, seed, session={}) {
  const base=await (await page.request.get('/api/bootstrap')).json();
  const body=wave();
  await page.route('**/api/audio/c8390249-e4fd-4417-aed2-4e909f5b805c',route=>{
    const match=/^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range||'');
    const headers={'Accept-Ranges':'bytes'};
    if(!match) return route.fulfill({contentType:'audio/wav',headers,body});
    const start=Number(match[1]),end=Math.min(body.length-1,Number(match[2]||body.length-1));
    if(start>end) return route.fulfill({status:416,headers:{'Content-Range':'bytes */'+body.length}});
    headers['Content-Range']=`bytes ${start}-${end}/${body.length}`;
    return route.fulfill({status:206,contentType:'audio/wav',headers,body:body.subarray(start,end+1)});
  });
  await page.route('**/api/bootstrap',route=>route.fulfill({json:{...base,...recordedSeed(seed),...session}}));
}
