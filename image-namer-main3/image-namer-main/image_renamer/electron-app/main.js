import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import fetch from 'node-fetch';
import Store from 'electron-store';
import chokidar from 'chokidar';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isDev = !app.isPackaged;
let mainWindow;
let watchers = new Map();
let undoStack = [];
let redoStack = [];
let historyCache = [];

const store = new Store({
  defaults: {
    settings: {
      watchedFolders: [],
      skipNormalNames: true,
      enableTagging: true,
      separator: 'dash',
      casing: 'title',
      customInstructions: '',
      autoPreview: true,
      showQueueThumbnails: true,
      tags: ['people', 'travel', 'work', 'documents', 'screenshots'],
      watchEnabled: false
    }
  }
});

const imageExtensions = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.tiff',
  '.heic',
  '.svg'
]);

const historyFile = () => path.join(app.getPath('userData'), 'rename-history.json');

async function loadHistory() {
  try {
    const file = historyFile();
    if (existsSync(file)) {
      const data = await fs.readFile(file, 'utf-8');
      historyCache = JSON.parse(data);
    } else {
      historyCache = [];
    }
  } catch (error) {
    console.error('Failed to load history', error);
    historyCache = [];
  }
}

async function persistHistory() {
  try {
    await fs.mkdir(path.dirname(historyFile()), { recursive: true });
    await fs.writeFile(historyFile(), JSON.stringify(historyCache, null, 2), 'utf-8');
  } catch (error) {
    console.error('Failed to persist history', error);
  }
}

function getSettings() {
  return store.get('settings');
}

function updateSettings(settings) {
  store.set('settings', settings);
  configureWatchers();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    backgroundColor: '#14171f',
    minWidth: 1200,
    minHeight: 720,
    webPreferences: {
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }
}

app.whenReady().then(async () => {
  await loadHistory();
  createWindow();
  configureWatchers();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

function isImage(filePath) {
  return imageExtensions.has(path.extname(filePath).toLowerCase());
}

function isGibberish(fileName) {
  const base = fileName.replace(/\.[^.]+$/, '');
  const normalPatterns = [/^[a-zA-Z]+(-[a-zA-Z]+)+$/, /^[a-zA-Z]+(_[a-zA-Z]+)+$/, /^[a-zA-Z]+(\s[a-zA-Z]+)+$/];
  if (normalPatterns.some((regex) => regex.test(base))) {
    return false;
  }

  const gibberishPatterns = [
    /^[A-Z]{2,}_?\d{2,}$/,
    /^IMG_?\d+$/,
    /^DSC_?\d+$/,
    /^PXL_?\d+$/,
    /^VID_?\d+$/,
    /^[a-f0-9]{8,}$/
  ];
  if (gibberishPatterns.some((regex) => regex.test(base))) {
    return true;
  }

  const ratioNumbers = (base.replace(/\D/g, '').length || 0) / (base.length || 1);
  const ratioUpper = (base.replace(/[^A-Z]/g, '').length || 0) / (base.length || 1);
  return ratioNumbers > 0.35 || ratioUpper > 0.6 || base.length < 5;
}

function wordsFromName(name) {
  return name
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.toLowerCase());
}

function applyCasing(words, casing) {
  if (!words.length) {
    return '';
  }
  switch (casing) {
    case 'upper':
      return words.join(' ').toUpperCase();
    case 'lower':
      return words.join(' ').toLowerCase();
    case 'kebab':
      return words.join('-').toLowerCase();
    case 'snake':
      return words.join('_').toLowerCase();
    case 'title':
      return words
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
    default:
      return words.join(' ');
  }
}

function applySeparator(name, separator) {
  if (!name) return name;
  const words = name.split(/\s+/);
  switch (separator) {
    case 'underscore':
      return words.join('_');
    case 'space':
      return words.join(' ');
    case 'none':
      return words.join('');
    case 'dash':
    default:
      return words.join('-');
  }
}

function sanitizeName(name) {
  return name.replace(/[\\/:*?"<>|]/g, '').trim();
}

async function requestGeminiName(filePath, options) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return null;
  }

  try {
    const prompt = buildPrompt(filePath, options);
    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent?key=' + apiKey,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: prompt
                }
              ]
            }
          ]
        })
      }
    );

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((part) => part.text).join(' ');
    if (!text) {
      return null;
    }
    const firstLine = text.split(/\n|\r/)[0];
    return sanitizeName(firstLine);
  } catch (error) {
    console.error('Gemini request failed', error);
    return null;
  }
}

function buildPrompt(filePath, options) {
  const baseName = path.basename(filePath);
  const folder = path.basename(path.dirname(filePath));
  const metadata = [
    `Existing filename: ${baseName}`,
    `Parent folder: ${folder}`,
    'The goal is to create a concise, descriptive file name for the image.',
    'Return only the filename without extension, no punctuation except hyphen/underscore/space if necessary.',
    'Avoid numbering unless there is a conflict. No quotes.'
  ];
  if (options.tags?.length) {
    metadata.push(`Tags to incorporate if natural: ${options.tags.join(', ')}`);
  }
  if (options.customInstructions) {
    metadata.push(`Custom instructions: ${options.customInstructions}`);
  }
  return metadata.join('\n');
}

function fallbackName(filePath) {
  const folder = path.basename(path.dirname(filePath));
  const base = folder && !isGibberish(folder) ? wordsFromName(folder).join(' ') : 'renamed image';
  const timestamp = new Date().toISOString().split('T')[0];
  return `${base} ${timestamp}`.trim();
}

async function generateName(filePath, options) {
  const attempt = await requestGeminiName(filePath, options);
  const baseName = attempt || fallbackName(filePath);
  const words = wordsFromName(baseName);
  if (options.casing === 'original') {
    return baseName;
  }
  const appliedCasing = applyCasing(words, options.casing);
  return applySeparator(appliedCasing, options.separator);
}

async function prepareRenameItem(filePath, options) {
  const stats = await fs.stat(filePath);
  if (!stats.isFile()) {
    return null;
  }
  const originalName = path.basename(filePath);
  if (options.skipNormalNames && !isGibberish(originalName)) {
    return {
      path: filePath,
      originalName,
      suggestedName: originalName,
      extension: path.extname(filePath),
      status: 'skipped',
      reason: 'Name appears descriptive',
      thumbnail: pathToFileURL(filePath).href
    };
  }

  const suggestedBase = await generateName(filePath, options);
  const extension = path.extname(filePath);
  return {
    path: filePath,
    originalName,
    suggestedName: sanitizeName(suggestedBase) + extension,
    extension,
    status: 'pending',
    reason: 'Ready for review',
    thumbnail: pathToFileURL(filePath).href
  };
}

async function collectImageFiles(targets) {
  const files = [];
  for (const target of targets) {
    try {
      const stats = await fs.stat(target);
      if (stats.isDirectory()) {
        const children = await fs.readdir(target);
        const nested = await collectImageFiles(children.map((child) => path.join(target, child)));
        files.push(...nested);
      } else if (stats.isFile() && isImage(target)) {
        files.push(target);
      }
    } catch (error) {
      console.error('Failed to inspect path', target, error);
    }
  }
  return files;
}

async function prepareRenameBatch(paths, options) {
  const imageFiles = await collectImageFiles(paths);
  const items = [];
  for (const filePath of imageFiles) {
    try {
      const item = await prepareRenameItem(filePath, options);
      if (item) {
        items.push(item);
      }
    } catch (error) {
      console.error('Failed to prepare item', error);
    }
  }
  return items;
}

async function ensureUniqueName(targetPath) {
  if (!existsSync(targetPath)) {
    return targetPath;
  }
  const dir = path.dirname(targetPath);
  const ext = path.extname(targetPath);
  const base = path.basename(targetPath, ext);
  let index = 1;
  let candidate = path.join(dir, `${base}-${index}${ext}`);
  while (existsSync(candidate)) {
    index += 1;
    candidate = path.join(dir, `${base}-${index}${ext}`);
  }
  return candidate;
}

async function applyRename(item) {
  const from = item.path;
  const provided = item.finalName || item.suggestedName;
  const ext = path.extname(provided) || item.extension || '';
  const base = sanitizeName(path.basename(provided, ext)) || 'renamed-image';
  const targetName = `${base}${ext}`;
  const to = path.join(path.dirname(from), targetName);
  const safeTarget = await ensureUniqueName(to);
  await fs.rename(from, safeTarget);
  return { from, to: safeTarget };
}

async function handleApplyRenames(items) {
  const applied = [];
  for (const item of items) {
    if (item.status === 'skipped') continue;
    try {
      const result = await applyRename(item);
      applied.push({
        originalPath: result.from,
        newPath: result.to,
        tags: item.tags || [],
        timestamp: new Date().toISOString(),
        originalName: path.basename(result.from),
        newName: path.basename(result.to),
        customInstructions: item.customInstructions || ''
      });
    } catch (error) {
      console.error('Failed to rename', item.path, error);
      mainWindow?.webContents.send('rename-error', {
        path: item.path,
        message: error.message
      });
    }
  }
  return applied;
}

function pushHistory(entries) {
  if (!entries.length) return;
  historyCache.unshift(...entries);
  undoStack.push(entries);
  redoStack = [];
  mainWindow?.webContents.send('history-updated', historyCache);
  persistHistory();
}

async function performUndo() {
  const last = undoStack.pop();
  if (!last) {
    return { success: false };
  }
  const reversed = [];
  for (const entry of last) {
    try {
      if (existsSync(entry.newPath)) {
        await fs.rename(entry.newPath, entry.originalPath);
        reversed.push(entry);
      }
    } catch (error) {
      console.error('Undo failed', error);
    }
  }
  redoStack.push(last);
  historyCache = historyCache.filter((entry) => !last.some((item) => item.timestamp === entry.timestamp));
  await persistHistory();
  mainWindow?.webContents.send('history-updated', historyCache);
  return { success: true };
}

async function performRedo() {
  const last = redoStack.pop();
  if (!last) {
    return { success: false };
  }
  const reapplied = [];
  for (const entry of last) {
    try {
      if (existsSync(entry.originalPath)) {
        const target = await ensureUniqueName(entry.newPath);
        await fs.rename(entry.originalPath, target);
        reapplied.push({ ...entry, newPath: target });
      }
    } catch (error) {
      console.error('Redo failed', error);
    }
  }
  undoStack.push(reapplied);
  historyCache.unshift(...reapplied);
  await persistHistory();
  mainWindow?.webContents.send('history-updated', historyCache);
  return { success: true };
}

function configureWatchers() {
  for (const watcher of watchers.values()) {
    watcher.close();
  }
  watchers = new Map();
  const settings = getSettings();
  if (!settings.watchEnabled) {
    return;
  }
  for (const folder of settings.watchedFolders) {
    if (!existsSync(folder)) continue;
    const watcher = chokidar.watch(folder, {
      ignoreInitial: true,
      awaitWriteFinish: true
    });
    watcher.on('add', async (filePath) => {
      if (!isImage(filePath)) return;
      const item = await prepareRenameItem(filePath, settings);
      if (!item || item.status === 'skipped') return;
      mainWindow?.webContents.send('watcher-queued', item);
    });
    watchers.set(folder, watcher);
  }
}

function openPathInExplorer(filePath) {
  shell.showItemInFolder(filePath);
}

ipcMain.handle('select-files', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Images', extensions: Array.from(imageExtensions).map((ext) => ext.replace('.', '')) }]
  });
  return canceled ? [] : filePaths;
});

ipcMain.handle('select-folder', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  return canceled ? [] : filePaths;
});

ipcMain.handle('process-files', async (event, payload) => {
  const { paths, options } = payload;
  const items = await prepareRenameBatch(paths, options);
  return items;
});

ipcMain.handle('apply-renames', async (event, items) => {
  const applied = await handleApplyRenames(items);
  pushHistory(applied);
  return applied;
});

ipcMain.handle('get-history', async () => {
  return historyCache;
});

ipcMain.handle('undo-last', async () => {
  return performUndo();
});

ipcMain.handle('redo-last', async () => {
  return performRedo();
});

ipcMain.handle('clear-history', async () => {
  historyCache = [];
  undoStack = [];
  redoStack = [];
  await persistHistory();
  mainWindow?.webContents.send('history-updated', historyCache);
  return true;
});

ipcMain.handle('export-history', async (event, { format }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    filters: [
      {
        name: 'History',
        extensions: [format === 'csv' ? 'csv' : 'json']
      }
    ]
  });
  if (canceled || !filePath) {
    return false;
  }
  if (format === 'csv') {
    const header = 'timestamp,originalName,newName,originalPath,newPath,tags\n';
    const rows = historyCache.map((entry) => {
      const line = [entry.timestamp, entry.originalName, entry.newName, entry.originalPath, entry.newPath, (entry.tags || []).join(';')]
        .map((value) => `"${(value || '').replace(/"/g, '""')}"`)
        .join(',');
      return line;
    });
    await fs.writeFile(filePath, header + rows.join('\n'), 'utf-8');
  } else {
    await fs.writeFile(filePath, JSON.stringify(historyCache, null, 2), 'utf-8');
  }
  return true;
});

ipcMain.handle('get-settings', async () => {
  return getSettings();
});

ipcMain.handle('save-settings', async (event, settings) => {
  updateSettings(settings);
  return true;
});

ipcMain.handle('open-in-folder', async (event, filePath) => {
  openPathInExplorer(filePath);
  return true;
});

ipcMain.handle('remove-watched-folder', async (event, folder) => {
  const settings = getSettings();
  settings.watchedFolders = settings.watchedFolders.filter((item) => item !== folder);
  updateSettings(settings);
  return settings;
});

ipcMain.handle('add-watched-folder', async (event, folder) => {
  const settings = getSettings();
  if (!settings.watchedFolders.includes(folder)) {
    settings.watchedFolders.push(folder);
  }
  updateSettings(settings);
  return settings;
});

app.on('quit', () => {
  for (const watcher of watchers.values()) {
    watcher.close();
  }
});
