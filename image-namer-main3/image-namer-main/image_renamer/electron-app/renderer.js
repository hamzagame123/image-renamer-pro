const api = window.smartRenamer;

const state = {
  settings: null,
  settingsDraft: null,
  queue: [],
  history: [],
  selectedIndex: 0,
  previewMode: false,
  autoPreview: true,
  showThumbnails: true,
  historyQuery: ''
};

const elements = {
  settingsBtn: document.getElementById('settingsBtn'),
  selectFolderBtn: document.getElementById('selectFolderBtn'),
  selectFilesBtn: document.getElementById('selectFilesBtn'),
  previewModeBtn: document.getElementById('previewModeBtn'),
  applyChangesBtn: document.getElementById('applyChangesBtn'),
  generateNewBtn: document.getElementById('generateNewBtn'),
  undoBtn: document.getElementById('undoBtn'),
  redoBtn: document.getElementById('redoBtn'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),
  historyList: document.getElementById('historyList'),
  queueList: document.getElementById('queueList'),
  dropZone: document.getElementById('dropZone'),
  previewImage: document.getElementById('previewImage'),
  previewList: document.getElementById('previewList'),
  previewDetails: document.getElementById('previewDetails'),
  previewTitle: document.getElementById('previewTitle'),
  activeTags: document.getElementById('activeTags'),
  autoPreviewToggle: document.getElementById('autoPreviewToggle'),
  thumbnailToggle: document.getElementById('thumbnailToggle'),
  historySearch: document.getElementById('historySearch'),
  settingsModal: document.getElementById('settingsModal'),
  closeSettings: document.getElementById('closeSettings'),
  cancelSettings: document.getElementById('cancelSettings'),
  saveSettings: document.getElementById('saveSettings'),
  watchToggle: document.getElementById('watchToggle'),
  skipNormalNamesToggle: document.getElementById('skipNormalNamesToggle'),
  taggingToggle: document.getElementById('taggingToggle'),
  separatorOptions: document.getElementById('separatorOptions'),
  casingOptions: document.getElementById('casingOptions'),
  customInstructions: document.getElementById('customInstructions'),
  defaultTags: document.getElementById('defaultTags'),
  addTagBtn: document.getElementById('addTagBtn'),
  newTagInput: document.getElementById('newTagInput'),
  watchedFolders: document.getElementById('watchedFolders'),
  addWatchFolder: document.getElementById('addWatchFolder'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  exportCsvBtn: document.getElementById('exportCsvBtn'),
  watchModal: document.getElementById('settingsModal')
};

function ensureExtension(name, extension) {
  if (!extension) return name;
  const lower = extension.toLowerCase();
  if (name.toLowerCase().endsWith(lower)) {
    return name;
  }
  return `${name}${extension}`;
}

function formatDate(timestamp) {
  const date = new Date(timestamp);
  return `${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function renderHistory() {
  const query = state.historyQuery.toLowerCase();
  const entries = state.history.filter((entry) => {
    if (!query) return true;
    return (
      entry.originalName.toLowerCase().includes(query) ||
      entry.newName.toLowerCase().includes(query) ||
      (entry.tags || []).some((tag) => tag.toLowerCase().includes(query))
    );
  });

  if (!entries.length) {
    elements.historyList.innerHTML = `<li class="empty-state"><strong>No history yet.</strong><span>Rename files to see them here.</span></li>`;
    return;
  }

  elements.historyList.innerHTML = entries
    .map(
      (entry, index) => `
        <li class="history-card" data-index="${index}" data-path="${entry.newPath}">
          <div class="meta">
            <span>${formatDate(entry.timestamp)}</span>
            <span class="status-pill">Renamed</span>
          </div>
          <div class="names">
            <span>Original: ${entry.originalName}</span>
            <span>New: ${entry.newName}</span>
          </div>
          <div class="tags">
            ${(entry.tags || [])
              .map((tag) => `<span class="tag-pill">#${tag}</span>`)
              .join('')}
          </div>
        </li>
      `
    )
    .join('');
}

function renderQueue() {
  if (!state.queue.length) {
    elements.queueList.innerHTML = `<li class="queue-empty">No files queued.</li>`;
    return;
  }

  const markup = state.queue
    .map((item, index) => {
      const tags = item.tags?.length ? item.tags.map((tag) => `<span class="tag-pill">#${tag}</span>`).join('') : '';
      const statusClass = item.status === 'skipped' ? 'status-pill skipped' : 'status-pill';
      const thumbContent = state.showThumbnails
        ? item.thumbnail
          ? `<img src="${item.thumbnail}" alt="${item.originalName}" />`
          : `<span>${(item.extension || '').replace('.', '').toUpperCase() || 'IMG'}</span>`
        : '<span>IMG</span>';
      return `
        <li class="queue-item" data-index="${index}">
          <div class="thumb">${thumbContent}</div>
          <div class="info">
            <span class="original">${item.originalName}</span>
            <span class="suggested">${item.finalName || item.suggestedName}</span>
            <div class="tags">${tags}</div>
          </div>
          <div class="actions">
            <button data-action="select">Preview</button>
            <button data-action="regenerate">Regenerate</button>
          </div>
          <div class="${statusClass}">${item.status === 'skipped' ? 'Skipped' : 'Pending'}</div>
        </li>
      `;
    })
    .join('');

  elements.queueList.innerHTML = markup;
}

function renderPreview() {
  if (!state.queue.length) {
    elements.previewImage.innerHTML = '<span>Image Preview</span>';
    elements.previewList.innerHTML = `<div class="empty-state"><strong>No files selected.</strong><span>Drop images or choose a folder to start.</span></div>`;
    elements.previewDetails.textContent = 'Drop images to begin';
    return;
  }
  if (state.selectedIndex >= state.queue.length) {
    state.selectedIndex = 0;
  }
  const item = state.queue[state.selectedIndex];
  elements.previewDetails.textContent = `${item.originalName} → ${item.finalName || item.suggestedName}`;
  elements.previewTitle.textContent = 'Preview';

  if (state.showThumbnails) {
    elements.previewImage.innerHTML = `<img src="${item.thumbnail || ''}" alt="${item.originalName}" />`;
  } else {
    elements.previewImage.innerHTML = '<span>Preview hidden</span>';
  }

  const tagMarkup = (item.tags || [])
    .map((tag) => `<span class="tag-pill">#${tag}</span>`)
    .join('');
  elements.activeTags.innerHTML = tagMarkup;

  const availableTags = state.settings.enableTagging ? state.settings.tags : [];

  const tagSection = state.settings.enableTagging
    ? `
      <div class="tag-selector">
        <div class="label">Tags</div>
        <div class="chip-group" id="itemTagGroup">
          ${availableTags
            .map((tag) => `<button class="chip ${item.tags?.includes(tag) ? 'active' : ''}" data-tag="${tag}">#${tag}</button>`)
            .join('')}
        </div>
        <div class="tag-input">
          <input type="text" id="customTagInput" placeholder="Add tag" />
          <button class="btn" id="addCustomTagBtn">Add</button>
        </div>
      </div>
    `
    : `
      <div class="queue-empty">Tagging is disabled in settings.</div>
    `;

  elements.previewList.innerHTML = `
    <div class="preview-card">
      <div>
        <div class="filename">Suggested name</div>
        <input id="finalNameInput" type="text" value="${item.finalName || item.suggestedName}" />
      </div>
      ${tagSection}
      <div>
        <label class="toggle-switch">
          <input type="checkbox" id="skipToggle" ${item.status === 'skipped' ? 'checked' : ''} />
          <span>Skip renaming for this file</span>
        </label>
      </div>
      <div class="status-pill ${item.status === 'skipped' ? 'skipped' : ''}">
        ${item.status === 'skipped' ? 'Will remain original name' : 'Ready to rename'}
      </div>
    </div>
  `;

  document.getElementById('finalNameInput').addEventListener('input', (event) => {
    item.finalName = event.target.value;
    renderQueue();
  });

  const skipToggle = document.getElementById('skipToggle');
  skipToggle.addEventListener('change', () => {
    item.status = skipToggle.checked ? 'skipped' : 'pending';
    renderQueue();
    renderPreview();
  });

  if (state.settings.enableTagging) {
    const tagGroup = document.getElementById('itemTagGroup');
    tagGroup?.addEventListener('click', (event) => {
      if (event.target instanceof HTMLElement && event.target.dataset.tag) {
        const tag = event.target.dataset.tag;
        if (!item.tags) item.tags = [];
        if (item.tags.includes(tag)) {
          item.tags = item.tags.filter((t) => t !== tag);
        } else {
          item.tags.push(tag);
        }
        renderPreview();
        renderQueue();
      }
    });
    const addCustomTagBtn = document.getElementById('addCustomTagBtn');
    const customTagInput = document.getElementById('customTagInput');
    addCustomTagBtn.addEventListener('click', () => {
      const value = customTagInput.value.trim();
      if (!value) return;
      if (!item.tags) item.tags = [];
      if (!item.tags.includes(value)) {
        item.tags.push(value);
      }
      customTagInput.value = '';
      renderPreview();
      renderQueue();
    });
  }
}

function openSettings() {
  state.settingsDraft = JSON.parse(JSON.stringify(state.settings));
  elements.settingsModal.classList.add('open');
  elements.settingsModal.setAttribute('aria-hidden', 'false');
  populateSettings();
}

function closeSettings() {
  elements.settingsModal.classList.remove('open');
  elements.settingsModal.setAttribute('aria-hidden', 'true');
  state.settingsDraft = null;
}

function populateSettings() {
  const settings = state.settingsDraft || state.settings;
  elements.watchToggle.checked = Boolean(settings.watchEnabled);
  elements.skipNormalNamesToggle.checked = Boolean(settings.skipNormalNames);
  elements.taggingToggle.checked = Boolean(settings.enableTagging);
  elements.customInstructions.value = settings.customInstructions || '';
  elements.autoPreviewToggle.checked = state.autoPreview;
  elements.thumbnailToggle.checked = state.showThumbnails;
  if (state.settingsDraft) {
    state.settingsDraft.autoPreview = state.autoPreview;
    state.settingsDraft.showQueueThumbnails = state.showThumbnails;
  }

  updateChipGroup(elements.separatorOptions, settings.separator);
  updateChipGroup(elements.casingOptions, settings.casing);
  renderWatchedFolders();
  renderDefaultTags();
}

function updateChipGroup(container, activeValue) {
  const buttons = Array.from(container.querySelectorAll('button'));
  buttons.forEach((button) => {
    if (button.dataset.value === activeValue) {
      button.classList.add('active');
    } else {
      button.classList.remove('active');
    }
  });
}

function renderWatchedFolders() {
  const folders = (state.settingsDraft || state.settings).watchedFolders || [];
  if (!folders.length) {
    elements.watchedFolders.innerHTML = `<p class="queue-empty">No folders selected.</p>`;
    return;
  }
  elements.watchedFolders.innerHTML = folders
    .map(
      (folder) => `
        <div class="queue-item">
          <div class="info">
            <span class="suggested">${folder}</span>
          </div>
          <div class="actions">
            <button data-folder="${folder}" class="remove-folder">Remove</button>
          </div>
        </div>
      `
    )
    .join('');

  elements.watchedFolders.querySelectorAll('.remove-folder').forEach((button) => {
    button.addEventListener('click', (event) => {
      const folder = event.currentTarget.dataset.folder;
      state.settingsDraft.watchedFolders = state.settingsDraft.watchedFolders.filter((t) => t !== folder);
      renderWatchedFolders();
    });
  });
}

function renderDefaultTags() {
  const tags = (state.settingsDraft || state.settings).tags || [];
  if (!tags.length) {
    elements.defaultTags.innerHTML = `<p class="queue-empty">No tags configured.</p>`;
    return;
  }
  elements.defaultTags.innerHTML = tags
    .map(
      (tag) => `
        <span class="tag-pill">#${tag} <button data-tag="${tag}">✕</button></span>
      `
    )
    .join('');

  elements.defaultTags.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', () => {
      const tag = button.dataset.tag;
      state.settingsDraft.tags = state.settingsDraft.tags.filter((t) => t !== tag);
      renderDefaultTags();
    });
  });
}

function collectSettings() {
  const separator = elements.separatorOptions.querySelector('.chip.active')?.dataset.value || 'dash';
  const casing = elements.casingOptions.querySelector('.chip.active')?.dataset.value || 'title';
  const base = state.settingsDraft ? { ...state.settings, ...state.settingsDraft } : { ...state.settings };
  return {
    ...base,
    watchEnabled: elements.watchToggle.checked,
    skipNormalNames: elements.skipNormalNamesToggle.checked,
    enableTagging: elements.taggingToggle.checked,
    separator,
    casing,
    customInstructions: elements.customInstructions.value,
    tags: [...(state.settingsDraft?.tags ?? state.settings.tags ?? [])],
    watchedFolders: [...(state.settingsDraft?.watchedFolders ?? state.settings.watchedFolders ?? [])],
    autoPreview: elements.autoPreviewToggle.checked,
    showQueueThumbnails: elements.thumbnailToggle.checked
  };
}

function bindSettingsEvents() {
  elements.separatorOptions.addEventListener('click', (event) => {
    if (event.target instanceof HTMLElement && event.target.dataset.value) {
      updateChipGroup(elements.separatorOptions, event.target.dataset.value);
    }
  });
  elements.casingOptions.addEventListener('click', (event) => {
    if (event.target instanceof HTMLElement && event.target.dataset.value) {
      updateChipGroup(elements.casingOptions, event.target.dataset.value);
    }
  });
  elements.addTagBtn.addEventListener('click', () => {
    const value = elements.newTagInput.value.trim();
    if (!value) return;
    if (!state.settingsDraft) {
      state.settingsDraft = JSON.parse(JSON.stringify(state.settings));
    }
    state.settingsDraft.tags = state.settingsDraft.tags || [];
    if (!state.settingsDraft.tags.includes(value)) {
      state.settingsDraft.tags.push(value);
    }
    elements.newTagInput.value = '';
    renderDefaultTags();
  });
  elements.addWatchFolder.addEventListener('click', async () => {
    const [folder] = await api.selectFolder();
    if (!folder) return;
    if (!state.settingsDraft) {
      state.settingsDraft = JSON.parse(JSON.stringify(state.settings));
    }
    state.settingsDraft.watchedFolders = state.settingsDraft.watchedFolders || [];
    if (!state.settingsDraft.watchedFolders.includes(folder)) {
      state.settingsDraft.watchedFolders.push(folder);
    }
    renderWatchedFolders();
  });
  elements.exportJsonBtn.addEventListener('click', () => api.exportHistory('json'));
  elements.exportCsvBtn.addEventListener('click', () => api.exportHistory('csv'));
}

function attachCoreEvents() {
  elements.settingsBtn.addEventListener('click', openSettings);
  elements.closeSettings.addEventListener('click', closeSettings);
  elements.cancelSettings.addEventListener('click', closeSettings);
  elements.saveSettings.addEventListener('click', async () => {
    const newSettings = collectSettings();
    await api.saveSettings(newSettings);
    state.settings = await api.getSettings();
    state.autoPreview = state.settings.autoPreview;
    state.showThumbnails = state.settings.showQueueThumbnails;
    elements.autoPreviewToggle.checked = state.autoPreview;
    elements.thumbnailToggle.checked = state.showThumbnails;
    closeSettings();
    renderQueue();
    renderPreview();
  });

  elements.selectFilesBtn.addEventListener('click', async () => {
    const paths = await api.selectFiles();
    if (!paths.length) return;
    await handleNewPaths(paths);
  });

  elements.selectFolderBtn.addEventListener('click', async () => {
    const folders = await api.selectFolder();
    if (!folders.length) return;
    const folder = folders[0];
    await handleNewPaths([folder]);
  });

  elements.previewModeBtn.addEventListener('click', () => {
    state.previewMode = !state.previewMode;
    elements.previewModeBtn.classList.toggle('active', state.previewMode);
    document.body.classList.toggle('preview-condensed', state.previewMode);
  });

  elements.applyChangesBtn.addEventListener('click', async () => {
    const pending = state.queue.filter((item) => item.status !== 'skipped');
    if (!pending.length) return;
    const payload = pending.map((item) => ({
      ...item,
      finalName: ensureExtension((item.finalName || item.suggestedName).trim(), item.extension)
    }));
    const result = await api.applyRenames(payload);
    if (Array.isArray(result)) {
      state.queue = state.queue.filter((item) => !result.find((entry) => entry.originalPath === item.path));
      renderQueue();
      renderPreview();
    }
  });

  elements.generateNewBtn.addEventListener('click', async () => {
    if (!state.queue.length) return;
    const item = state.queue[state.selectedIndex];
    await regenerateItem(item, state.selectedIndex);
  });

  elements.undoBtn.addEventListener('click', async () => {
    await api.undoLast();
  });

  elements.redoBtn.addEventListener('click', async () => {
    await api.redoLast();
  });

  elements.clearHistoryBtn.addEventListener('click', async () => {
    const confirmClear = confirm('Clear entire rename history?');
    if (!confirmClear) return;
    await api.clearHistory();
  });

  elements.historySearch.addEventListener('input', (event) => {
    state.historyQuery = event.target.value;
    renderHistory();
  });

  elements.autoPreviewToggle.addEventListener('change', (event) => {
    state.autoPreview = event.target.checked;
    if (state.settingsDraft) {
      state.settingsDraft.autoPreview = state.autoPreview;
    }
  });

  elements.thumbnailToggle.addEventListener('change', (event) => {
    state.showThumbnails = event.target.checked;
    if (state.settingsDraft) {
      state.settingsDraft.showQueueThumbnails = state.showThumbnails;
    }
    renderQueue();
    renderPreview();
  });

  bindDropZone();
}

function bindDropZone() {
  const dropZone = elements.dropZone;
  const preventDefaults = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach((eventName) => {
    dropZone.addEventListener(eventName, preventDefaults, false);
  });

  dropZone.addEventListener('dragover', () => dropZone.classList.add('dragging'));
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragging'));
  dropZone.addEventListener('drop', async (event) => {
    dropZone.classList.remove('dragging');
    const files = Array.from(event.dataTransfer.files);
    const paths = files.map((file) => file.path);
    if (paths.length) {
      await handleNewPaths(paths);
    }
  });
}

async function regenerateItem(item, index) {
  const options = getProcessingOptions();
  const response = await api.processFiles([item.path], options);
  if (response?.length) {
    const updated = response[0];
    state.queue[index] = {
      ...item,
      ...updated,
      finalName: updated.suggestedName,
      tags: item.tags || [],
      thumbnail: updated.thumbnail || item.thumbnail,
      status: item.status
    };
    renderQueue();
    renderPreview();
  }
}

function getProcessingOptions() {
  return {
    skipNormalNames: state.settings.skipNormalNames,
    customInstructions: state.settings.customInstructions,
    casing: state.settings.casing,
    separator: state.settings.separator,
    tags: state.settings.tags
  };
}

async function handleNewPaths(paths) {
  const options = getProcessingOptions();
  const items = await api.processFiles(paths, options);
  const enriched = items.map((item) => ({
    ...item,
    finalName: item.suggestedName,
    tags: [],
    thumbnail: item.thumbnail
  }));
  state.queue.push(...enriched);
  if (state.autoPreview) {
    state.selectedIndex = state.queue.length - enriched.length;
  }
  renderQueue();
  renderPreview();
}

function wireQueueInteractions() {
  elements.queueList.addEventListener('click', async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const itemElement = target.closest('.queue-item');
    if (!itemElement) return;
    const index = Number(itemElement.dataset.index);
    const item = state.queue[index];
    if (target.dataset.action === 'select') {
      state.selectedIndex = index;
      renderPreview();
    }
    if (target.dataset.action === 'regenerate') {
      await regenerateItem(item, index);
    }
  });
}

function wireHistoryInteractions() {
  elements.historyList.addEventListener('click', (event) => {
    const card = event.target.closest('.history-card');
    if (!card) return;
    const path = card.dataset.path;
    if (path) {
      api.openInFolder(path);
    }
  });
}

function initializeWatchers() {
  api.onWatcherQueued(async (item) => {
    state.queue.push({
      ...item,
      finalName: item.suggestedName,
      tags: [],
      thumbnail: item.thumbnail
    });
    renderQueue();
    if (state.autoPreview) {
      state.selectedIndex = state.queue.length - 1;
      renderPreview();
    }
  });

  api.onHistoryUpdated((history) => {
    state.history = history;
    renderHistory();
  });

  api.onRenameError((payload) => {
    alert(`Failed to rename ${payload.path}: ${payload.message}`);
  });
}

async function bootstrap() {
  state.settings = await api.getSettings();
  state.autoPreview = Boolean(state.settings.autoPreview ?? true);
  state.showThumbnails = Boolean(state.settings.showQueueThumbnails ?? true);
  elements.autoPreviewToggle.checked = state.autoPreview;
  elements.thumbnailToggle.checked = state.showThumbnails;
  state.history = await api.getHistory();
  renderHistory();
  renderQueue();
  renderPreview();
  attachCoreEvents();
  bindSettingsEvents();
  wireQueueInteractions();
  wireHistoryInteractions();
  initializeWatchers();
}

bootstrap();
