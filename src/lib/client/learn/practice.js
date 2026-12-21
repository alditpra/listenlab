export const skills = {
  kata:['Tebak Kata','Dengarkan kata sebelum dan sesudah bagian yang kosong.'],
  cek:['Benar / Salah','Bandingkan pernyataannya dengan ucapan pembicara.'],
  angka:['Detail angka','Perhatikan angka dan satuan yang menyertainya.'],
  ungkapan:['Makna ungkapan','Dengarkan situasi saat ungkapan itu dipakai.'],
  detail:['Detail percakapan','Cari informasi yang diminta dalam percakapan.'],
  maksud:['Maksud pembicara','Perhatikan nada dan pilihan kata pembicara.'],
  alasan:['Alasan','Cari alasan di balik saran pembicara.'],
  inti:['Paham Inti','Perhatikan tujuan pembicara dan inti percakapan.']
};

export function questionInfo(q, index) {
  const base=q.type==='tebak_kata'?'kata':q.type==='benar_salah'?'cek':'inti';
  const skill=base==='inti' && Object.hasOwn(skills,q.focus) ? q.focus : base;
  return {skill,sourceIndex:index};
}
