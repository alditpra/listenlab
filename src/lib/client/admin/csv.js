export function createCsv(lab) {
  const { state } = lab;
  function downloadCsvTemplate() {
    const csvRows = [
      'tipe,pertanyaan,opsi_a,opsi_b,opsi_c,jawaban_benar',
      'tebak_kata,"Can I get a regular iced coffee, ___?",takeaway,to-go,parcel,B',
      'benar_salah,"Pembeli menolak tambahan krim sama sekali.",Benar,Salah,,Salah',
      'angka,"Berapa total harga kopinya?",3 dolar,4 dolar,5 dolar,B',
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'contoh-tabel-soal-listenlab.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    lab.ui.showToast('Contoh tabel soal sudah diunduh.');
  }

  function parseCsvText(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    // Strip BOM if present
    const clean = text.replace(/^\uFEFF/, '');

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(field.trim());
          rows.push(row);
          row = [];
          field = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(field.trim());
          rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field.trim());
      rows.push(row);
    }
    return rows.filter((r) => r.some((cell) => cell !== ''));
  }

  function handleCsvImportFile(file) {
    if (!file || !state.adminTopicDraft) return;
    const existing = (state.adminTopicDraft.quiz || []).filter((q) => (q.prompt || '').trim());
    if (existing.length > 0) {
      lab.ui.askConfirm({
        title: 'Ganti soal yang sudah ada?',
        message: `Soal dari tabel akan mengganti ${existing.length} soal yang sudah tertulis di formulir ini. Soal lama tidak bisa dikembalikan.`,
        confirmLabel: 'Ya, ganti soal',
        danger: true,
        onConfirm: () => doCsvImportFile(file),
      });
      return;
    }
    doCsvImportFile(file);
  }

  function doCsvImportFile(file) {
    if (!file || !state.adminTopicDraft) return;
    const importingFor=state.adminTopicDraft;
    const reader = new FileReader();
    reader.onload = (e) => {
      if(state.adminTopicDraft!==importingFor) return;
      const text = String(e.target.result || '');
      const rows = parseCsvText(text);
      if (rows.length < 2) {
        state.csvImportFeedback = {
          type: 'error',
          message: `File "${file.name}" kosong, tidak ada soalnya.`,
          details: [],
        };
        lab.dialogs.renderModal();
        return;
      }

      const header = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'));
      const idxTipe = header.indexOf('tipe');
      const idxPertanyaan = header.indexOf('pertanyaan');
      const idxA = header.indexOf('opsi_a');
      const idxB = header.indexOf('opsi_b');
      const idxC = header.indexOf('opsi_c');
      const idxJawab = header.indexOf('jawaban_benar');

      if (idxPertanyaan === -1 || idxJawab === -1) {
        state.csvImportFeedback = {
          type: 'error',
          message: 'Judul kolom tabelnya belum sesuai. Pastikan ada kolom "pertanyaan" dan "jawaban_benar", seperti di contoh tabel.',
          details: [],
        };
        lab.dialogs.renderModal();
        return;
      }

      const imported = [];
      const skipped = [];

      for (let r = 1; r < rows.length; r++) {
        const cols = rows[r];
        const rowNum = r + 1;
        const rawTipe = (idxTipe >= 0 ? cols[idxTipe] || '' : 'paham_inti').toLowerCase().replace(/\s+/g, '_');
        const prompt = (cols[idxPertanyaan] || '').trim();
        let optA = idxA >= 0 ? (cols[idxA] || '').trim() : '';
        let optB = idxB >= 0 ? (cols[idxB] || '').trim() : '';
        let optC = idxC >= 0 ? (cols[idxC] || '').trim() : '';
        const rawAns = (cols[idxJawab] || '').trim();

        if (!prompt) {
          skipped.push(`Baris ${rowNum}: pertanyaannya kosong, baris ini dilewati.`);
          continue;
        }

        let type = 'paham_inti';
        if (['tebak_kata', 'fill', 'tebak'].includes(rawTipe)) type = 'tebak_kata';
        else if (['benar_salah', 'tf', 'true_false'].includes(rawTipe)) type = 'benar_salah';

        let options = [];
        if (type === 'benar_salah') {
          options = [optA || 'Benar', optB || 'Salah'];
        } else {
          options = [optA, optB, optC].filter((o) => o !== '');
          if (options.length !== 3) {
            skipped.push(`Baris ${rowNum}: isi tiga pilihan jawaban.`);
            continue;
          }
        }

        // Resolve answer index (A/B/C or matching option text)
        let ansIdx = -1;
        const upperAns = rawAns.toUpperCase();
        if (upperAns === 'A' && options.length >= 1) ansIdx = 0;
        else if (upperAns === 'B' && options.length >= 2) ansIdx = 1;
        else if (upperAns === 'C' && options.length >= 3) ansIdx = 2;
        else {
          const matchIdx = options.findIndex((o) => o.toLowerCase() === rawAns.toLowerCase());
          if (matchIdx >= 0) ansIdx = matchIdx;
        }

        if (ansIdx < 0 || ansIdx >= options.length) {
          skipped.push(`Baris ${rowNum}: jawaban_benar "${rawAns}" tidak dikenali, baris ini dilewati.`);
          continue;
        }

        imported.push({
          type,
          ...(['angka','ungkapan','detail','alasan','maksud'].includes(rawTipe)?{focus:rawTipe}:{}),
          prompt,
          options,
          answer: ansIdx,
        });
      }

      if (imported.length === 0) {
        state.csvImportFeedback = {
          type: 'error',
          message: `Tidak ada soal yang bisa diambil dari "${file.name}". Cek lagi isi tabelnya.`,
          details: skipped,
        };
      } else {
        state.adminTopicDraft.quiz = imported;
        state.csvImportFeedback = {
          type: 'success',
          message: `${imported.length} soal berhasil diambil dari ${file.name}.`,
          details: skipped,
        };
        lab.ui.showToast(`${imported.length} soal sudah masuk ke formulir.`);
      }
      lab.dialogs.renderModal();
    };
    reader.readAsText(file);
  }

  return {
    downloadCsvTemplate, handleCsvImportFile
  };
}
