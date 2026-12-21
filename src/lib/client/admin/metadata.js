import { safeId } from '../shared/model.js';
import { escapeHtml, getColorPreset } from '../shared/format.js';

export function createMetadata(lab) {
  const { bind, render, state } = lab;
  function openAccentModal(accentId = null) {
    if (!lab.session.requireAdmin()) return;
    if (accentId) {
      const a = state.accents.find((x) => x.id === accentId);
      if (!a) return;
      state.accentDraft = { ...a, isNew: false };
    } else {
      state.accentDraft = { id: '', label: '', code: '', colorId: 'emerald', isNew: true };
    }
    state.accentModalOpen = true;
    state.accentSnapshot = JSON.stringify(state.accentDraft);
    lab.dialogs.renderModal();
  }

  function closeAccentModal() {
    state.accentModalOpen = false;
    state.accentDraft = null;
    state.accentSnapshot = '';
    lab.dialogs.renderModal();
  }

  function requestCloseAccentModal() {
    const dirty =
      state.accentDraft && JSON.stringify(state.accentDraft) !== state.accentSnapshot;
    if (!dirty) {
      closeAccentModal();
      return;
    }
    lab.ui.askConfirm({
      title: 'Buang perubahan?',
      message: 'Perubahan aksen ini belum disimpan. Kalau ditutup sekarang, perubahan itu hilang.',
      confirmLabel: 'Buang perubahan',
      danger: true,
      onConfirm: closeAccentModal,
    });
  }

  async function saveAccentDraft(ev) {
    if (ev) ev.preventDefault();
    if (!lab.session.requireAdmin()) return;
    const d = state.accentDraft;
    if (!d) return;
    const label = d.label.trim();
    const code = d.code.trim().toUpperCase().slice(0, 4);
    if (!label || !code) {
      lab.ui.showToast('Nama aksen dan singkatannya harus diisi.');
      return;
    }

    if (d.isNew) {
      const newId = `${safeId(label, 'item')}-${Date.now().toString().slice(-5)}`;
      state.accents.push({ id: newId, label, code, colorId: d.colorId });
    } else {
      const idx = state.accents.findIndex((x) => x.id === d.id);
      if (idx >= 0) {
        state.accents[idx] = { ...state.accents[idx], label, code, colorId: d.colorId };
      }
    }
    if (!await lab.inventory.saveCatalog('accents',d.isNew?state.accents.at(-1).id:d.id)) return;
    closeAccentModal();
    lab.ui.showToast(d.isNew ? 'Aksen baru sudah ditambahkan.' : 'Aksen sudah diubah.');
    render();
  }

  function deleteAccent(accentId) {
    if (!lab.session.requireAdmin()) return;
    if (lab.catalog.countTopicsByAccent(accentId) > 0) {
      lab.ui.showToast('Aksen ini masih dipakai topik, jadi tidak bisa dihapus.');
      return;
    }
    const accent = state.accents.find((a) => a.id === accentId);
    lab.ui.askConfirm({
      title: 'Hapus aksen ini?',
      message: `Aksen "${accent ? accent.label : ''}" akan dihapus dari saringan dan formulir.`,
      confirmLabel: 'Hapus aksen',
      danger: true,
      onConfirm: async () => {
        state.accents = state.accents.filter((a) => a.id !== accentId);
        if (state.filterAccent === accentId) state.filterAccent = 'Semua';
        if (!await lab.inventory.saveCatalog('accents',accentId)) return;
        lab.ui.showToast('Aksen sudah dihapus.');
        render();
      },
    });
  }

  function openCategoryModal(catId = null) {
    if (!lab.session.requireAdmin()) return;
    if (catId) {
      const c = state.categories.find((x) => x.id === catId);
      if (!c) return;
      state.categoryDraft = { ...c, isNew: false };
    } else {
      state.categoryDraft = { id: '', label: '', icon: 'globe', isNew: true };
    }
    state.categoryModalOpen = true;
    state.categorySnapshot = JSON.stringify(state.categoryDraft);
    lab.dialogs.renderModal();
  }

  function closeCategoryModal() {
    state.categoryModalOpen = false;
    state.categoryDraft = null;
    state.categorySnapshot = '';
    lab.dialogs.renderModal();
  }

  function requestCloseCategoryModal() {
    const dirty =
      state.categoryDraft &&
      JSON.stringify(state.categoryDraft) !== state.categorySnapshot;
    if (!dirty) {
      closeCategoryModal();
      return;
    }
    lab.ui.askConfirm({
      title: 'Buang perubahan?',
      message: 'Perubahan kategori ini belum disimpan. Kalau ditutup sekarang, perubahan itu hilang.',
      confirmLabel: 'Buang perubahan',
      danger: true,
      onConfirm: closeCategoryModal,
    });
  }

  async function saveCategoryDraft(ev) {
    if (ev) ev.preventDefault();
    if (!lab.session.requireAdmin()) return;
    const d = state.categoryDraft;
    if (!d) return;
    const label = d.label.trim();
    if (!label) {
      lab.ui.showToast('Nama kategori harus diisi.');
      return;
    }
    if (d.isNew) {
      const newId = `${safeId(label, 'item')}-${Date.now().toString().slice(-5)}`;
      state.categories.push({ id: newId, label, icon: d.icon || 'globe' });
    } else {
      const idx = state.categories.findIndex((x) => x.id === d.id);
      if (idx >= 0) {
        state.categories[idx] = { ...state.categories[idx], label, icon: d.icon || 'globe' };
      }
    }
    if (!await lab.inventory.saveCatalog('categories',d.isNew?state.categories.at(-1).id:d.id)) return;
    closeCategoryModal();
    lab.ui.showToast(d.isNew ? 'Kategori baru sudah ditambahkan.' : 'Kategori sudah diubah.');
    render();
  }

  function deleteCategory(catId) {
    if (!lab.session.requireAdmin()) return;
    if (lab.catalog.countTopicsByCategory(catId) > 0) {
      lab.ui.showToast('Kategori ini masih dipakai topik, jadi tidak bisa dihapus.');
      return;
    }
    const cat = state.categories.find((c) => c.id === catId);
    lab.ui.askConfirm({
      title: 'Hapus kategori ini?',
      message: `Kategori "${cat ? cat.label : ''}" akan dihapus dari saringan dan formulir.`,
      confirmLabel: 'Hapus kategori',
      danger: true,
      onConfirm: async () => {
        state.categories = state.categories.filter((c) => c.id !== catId);
        if (state.filterCategory === catId) state.filterCategory = 'Semua';
        if (!await lab.inventory.saveCatalog('categories',catId)) return;
        lab.ui.showToast('Kategori sudah dihapus.');
        render();
      },
    });
  }

  function renderAdminAccentsTab() {
    return `
      <div class="space-y-4">

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${state.accents
            .map((a) => {
              const color = getColorPreset(a.colorId);
              const usedCount = lab.catalog.countTopicsByAccent(a.id);
              const locked = usedCount > 0;
              return `
                <div class="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div class="flex items-center gap-3 min-w-0">
                    <span class="w-10 h-10 rounded-xl flex items-center justify-center border ${color.pill} font-mono text-xs font-extrabold shrink-0">
                      ${escapeHtml(a.code)}
                    </span>
                    <div class="min-w-0">
                      <div class="text-sm font-extrabold text-ink truncate">${escapeHtml(a.label)}</div>
                      <div class="text-[11px] font-semibold text-slate-400">Dipakai ${usedCount} topik</div>
                    </div>
                  </div>

                  <div class="flex items-center gap-2 shrink-0">
                    <button
                      data-lab-click="${bind(80, function(event) { openAccentModal(a.id) })}"
                      class="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                      <span>Ubah</span>
                    </button>

                    <button
                      data-lab-click="${bind(81, function(event) { deleteAccent(a.id) })}"
                      aria-label="Hapus aksen ${escapeHtml(a.label)}"
                      ${locked ? 'disabled title="Tidak bisa dihapus karena masih dipakai topik"' : ''}
                      class="min-h-[44px] w-11 rounded-xl inline-flex items-center justify-center transition ${
                        locked
                          ? 'bg-slate-100 text-slate-300 cursor-not-allowed'
                          : 'bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer'
                      }"
                    >
                      <i data-lucide="${locked ? 'lock' : 'trash-2'}" class="w-4 h-4"></i>
                    </button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  function renderAdminCategoriesTab() {
    return `
      <div class="space-y-4">

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${state.categories
            .map((c) => {
              const usedCount = lab.catalog.countTopicsByCategory(c.id);
              const locked = usedCount > 0;
              return `
                <div class="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div class="flex items-center gap-3 min-w-0">
                    <span class="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <i data-lucide="${escapeHtml(c.icon)}" class="w-5 h-5"></i>
                    </span>
                    <div class="min-w-0">
                      <div class="text-sm font-extrabold text-ink truncate">${escapeHtml(c.label)}</div>
                      <div class="text-[11px] font-semibold text-slate-400">Dipakai ${usedCount} topik</div>
                    </div>
                  </div>

                  <div class="flex items-center gap-2 shrink-0">
                    <button
                      data-lab-click="${bind(82, function(event) { openCategoryModal(c.id) })}"
                      class="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                      <span>Ubah</span>
                    </button>

                    <button
                      data-lab-click="${bind(83, function(event) { deleteCategory(c.id) })}"
                      aria-label="Hapus kategori ${escapeHtml(c.label)}"
                      ${locked ? 'disabled title="Tidak bisa dihapus karena masih dipakai topik"' : ''}
                      class="min-h-[44px] w-11 rounded-xl inline-flex items-center justify-center transition ${
                        locked
                          ? 'bg-slate-100 text-slate-300 cursor-not-allowed'
                          : 'bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer'
                      }"
                    >
                      <i data-lucide="${locked ? 'lock' : 'trash-2'}" class="w-4 h-4"></i>
                    </button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  return {
    openAccentModal, openCategoryModal, renderAdminAccentsTab, renderAdminCategoriesTab,
    requestCloseAccentModal, requestCloseCategoryModal, saveAccentDraft, saveCategoryDraft
  };
}
