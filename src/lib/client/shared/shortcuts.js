export function createShortcuts(lab) {
  const { listen, state } = lab;
  listen(window, 'pointerdown', () => {
    document.documentElement.removeAttribute('data-keyboard');
  }, { passive: true, capture: true });
  listen(window, 'keydown', () => {
    document.documentElement.setAttribute('data-keyboard', '');
  }, true);

  listen(window, 'keydown', (e) => {
    if (document.getElementById('connection-test')?.open) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.defaultPrevented) return;
    const tag = (e.target && e.target.tagName) || '';

    // Escape selalu bekerja, termasuk saat kursor di dalam isian formulir
    if (e.key === 'Escape') {
      const menu=document.querySelector('.ll-more[data-open]');
      if(menu && !lab.ui.isAnyModalOpen()){lab.topics.setTopicMenu(menu, false, true);return;}
      if(!lab.ui.isAnyModalOpen() && state.view==='admin' && state.sampleId){lab.audio.stopSample();return;}
      if (state.confirmDialog) lab.ui.closeConfirm();
      else if (state.authModalOpen) lab.session.closeAuth();
      else if (state.vocabModalTopicId) lab.navigation.closeVocabModal();
      else if (state.profileModalOpen) lab.session.closeProfile();
      else if (state.adminTopicModalOpen) lab.editor.requestCloseAdminTopicModal();
      else if (state.accentModalOpen) lab.metadata.requestCloseAccentModal();
      else if (state.categoryModalOpen) lab.metadata.requestCloseCategoryModal();
      else if (state.filterDrawerOpen) lab.home.closeFilters();
      else if (state.view === 'quiz') lab.quiz.backToPlayer();
      else if (state.view === 'player' || state.view === 'result') {
        if (state.previewMode) lab.navigation.exitPreview();
        else lab.navigation.goHome();
      }
      return;
    }

    // Focus trap: Tab berputar di dalam dialog teratas
    if (e.key === 'Tab' && lab.ui.isAnyModalOpen()) {
      const root = document.getElementById('modal-root');
      const dlg = state.confirmDialog
        ? root.querySelector('[data-confirm-dialog]')
        : root.querySelector('[role="dialog"]');
      if (!dlg) return;
      const focusables = Array.from(
        dlg.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex]')
      ).filter((el) => !el.disabled && !el.closest('[inert]') && el.getClientRects().length && el.tabIndex >= 0);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!dlg.contains(document.activeElement)) {
        e.preventDefault(); (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && (document.activeElement === first || document.activeElement === dlg)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
      return;
    }

    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
    // Spasi/Enter pada tombol yang sedang fokus sudah mengklik tombol itu;
    // jangan jalankan shortcut juga (nanti play/pause dobel).
    if (tag === 'BUTTON' && (e.code === 'Space' || e.key === 'Enter')) return;

    if (
      state.authModalOpen ||
      state.profileModalOpen ||
      state.adminTopicModalOpen ||
      state.accentModalOpen ||
      state.categoryModalOpen ||
      state.vocabModalTopicId ||
      state.filterDrawerOpen ||
      state.confirmDialog ||
      state.view === 'admin'
    ) return;

    if (e.repeat && ['Space', 'Enter', 'KeyR'].includes(e.code)) {
      e.preventDefault();
      return;
    }
    if (state.view === 'player') {
      if (e.code === 'Space') { e.preventDefault(); lab.audio.togglePlay(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); lab.audio.rewind5(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); lab.audio.forward5(); }
      else if (e.key.toLowerCase() === 'r') { e.preventDefault(); lab.audio.restartAudio(); }
      else if (e.key === '[') { e.preventDefault(); lab.audio.setSpeedIndex(state.speedIndex - 1); }
      else if (e.key === ']') { e.preventDefault(); lab.audio.setSpeedIndex(state.speedIndex + 1); }
      return;
    }

    if (state.view === 'quiz') {
      const topic = lab.catalog.getTopic();
      if (!topic) return;
      const q = state.quizItems[state.quizIndex];

      if (e.code === 'Space') { e.preventDefault(); lab.audio.togglePlay(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); lab.audio.rewind5(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); lab.audio.forward5(); }
      else if (
        state.selectedAnswer === null &&
        ['1', '2', '3', 'a', 'b', 'c'].includes(e.key.toLowerCase())
      ) {
        const k = e.key.toLowerCase();
        const idx = ['1', '2', '3'].includes(k) ? parseInt(k, 10) - 1 : k.charCodeAt(0) - 97;
        if (idx < q.options.length) {
          e.preventDefault();
          lab.quiz.submitQuizAnswer(idx);
        }
      } else if (state.selectedAnswer !== null && e.key === 'Enter') {
        e.preventDefault();
        lab.quiz.nextQuestion();
      }
    }
  });
}
