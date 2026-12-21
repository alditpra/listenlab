-- Keep the original content, version and attempts. A text-only or linked
-- lesson stays in the administrator's drafts until a recording is attached.
UPDATE topics SET status='draft',
  body=json_set(body,'$.status','draft','$.durationSec',0,
    '$.audioPending',json(CASE WHEN json_extract(body,'$.audioMissing') THEN 'false' ELSE 'true' END))
  WHERE audio_id IS NULL;
-- The original prototype did not persist the listening focus.
-- Match the original question and leave custom lessons alone.
WITH lessons(id,question,focus) AS (VALUES
  ('am-kopi-ny','Berapa harga kopinya?','angka'),
  ('am-update-produk','Apa arti "touch base" pada awal kalimat?','ungkapan'),
  ('am-bandara-lax','Apa yang diminta petugas untuk diperiksa?','detail'),
  ('br-kereta-london','Bagaimana cara melewati gerbang stasiun?','detail'),
  ('br-teh-kantor','Apa arti "cheers mate" pada percakapan ini?','ungkapan'),
  ('br-jadwal-proyek','Apa maksud "completely sorted"?','ungkapan'),
  ('au-sarapan-melbourne','Apa arti "no worries" dari pelayan?','ungkapan'),
  ('au-akhir-pekan','Jam berapa panggangan mulai dinyalakan?','angka'),
  ('au-liburan-sydney','Kenapa disarankan naik kapal lebih pagi?','alasan'),
  ('in-makanan-bungkus','Berapa lama pembeli diminta menunggu?','angka'),
  ('in-majukan-meeting','Apa arti "revert back" di sini?','ungkapan'),
  ('in-dinas-luar','Apa maksud "do the needful"?','ungkapan'),
  ('am-apotek','Kapan obat sebaiknya diminum?','detail'),
  ('am-perpustakaan','Apa yang harus ditunjukkan untuk membuat kartu?','detail'),
  ('am-apartemen','Berapa uang jaminannya?','angka'),
  ('am-wawancara','Pengalaman apa yang diceritakan pelamar?','detail'),
  ('am-iklan-podcast','Bagian iklan ini mempromosikan apa?','inti'),
  ('br-cuaca','Kapan piknik akhirnya direncanakan?','detail'),
  ('br-paket-pos','Berapa ongkos kirimnya?','angka'),
  ('br-dokter','Sudah berapa lama pasien batuk?','angka'),
  ('br-seminar','Apa usul yang dicatat untuk sesi berikutnya?','inti'),
  ('br-penilaian','Kritik halus apa yang disampaikan atasan?','maksud'),
  ('au-supermarket','Syarat apa agar alpukat setengah harga?','detail'),
  ('au-barbeku','Jam berapa tamu diminta datang?','angka'),
  ('au-rumah-bersama','Di mana jadwal giliran bersih-bersih ditempel?','detail'),
  ('au-bantuan-teknis','Janji apa yang diberikan petugas?','inti'),
  ('in-bajaj','Harga akhir yang disepakati berapa?','angka'),
  ('in-pulsa','Berapa kuota hariannya?','angka'),
  ('in-kelas-online','Langkah apa yang dilakukan pertama?','detail'),
  ('in-tawar-pemasok','Syarat apa agar harga bisa disamai?','detail')
)
UPDATE topics SET body=json_set(body,'$.quiz[2].focus',lessons.focus)
FROM lessons WHERE topics.id=lessons.id AND topics.audio_id IS NULL
  AND json_extract(body,'$.quiz[2].prompt')=lessons.question
  AND json_extract(body,'$.quiz[2].type')='paham_inti'
  AND json_extract(body,'$.quiz[2].focus') IS NULL;
UPDATE catalog SET revision=revision+1 WHERE id=1;
