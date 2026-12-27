const selectFolderBtn = document.getElementById('select-folder-btn');
const folderStatus = document.getElementById('folder-status');
const namesList = document.getElementById('names-list');
const recursiveScanInput = document.getElementById('recursive-scan');
const extFilterSelect = document.getElementById('ext-filter');
const processBtn = document.getElementById('process-btn');
const resultsView = document.getElementById('results-view');
const logs = document.getElementById('logs');
const targetCountEl = document.getElementById('target-count');
const matchedCountEl = document.getElementById('matched-count');
const foundCountEl = document.getElementById('found-count');
const progressFill = document.getElementById('progress-fill');
const exportOptions = document.getElementById('export-options');
const exportFolderBtn = document.getElementById('export-folder-btn');
const exportZipBtn = document.getElementById('export-zip-btn');
const rescanBtn = document.getElementById('rescan-btn');

let directoryHandle = null;
let foundFiles = []; // Storage for { name, uniqueName, handle }

// Check File System Access API support
if (!window.showDirectoryPicker) {
    selectFolderBtn.disabled = true;
    folderStatus.textContent = "Your browser does not support folder access. Please use Chrome or Edge.";
    folderStatus.classList.add('log-error');
}

selectFolderBtn.addEventListener('click', async () => {
    try {
        directoryHandle = await window.showDirectoryPicker();
        folderStatus.textContent = `Selected: ${directoryHandle.name}`;
        folderStatus.classList.remove('log-error');
        checkReady();
    } catch (err) {
        if (err?.name === 'AbortError') return;
        console.error(err);
        folderStatus.textContent = "Failed to access folder.";
        folderStatus.classList.add('log-error');
    }
});

namesList.addEventListener('input', checkReady);
recursiveScanInput.addEventListener('change', resetScanControls);
extFilterSelect.addEventListener('change', resetScanControls);
rescanBtn.addEventListener('click', () => {
    resetScanControls();
    runScan();
});

function resetScanControls() {
    exportOptions.style.display = 'none';
    processBtn.style.display = 'flex';
    checkReady();
}

function checkReady() {
    const names = getNamesArray();
    processBtn.disabled = !(directoryHandle && names.length > 0);
}

function getNamesArray() {
    const seen = new Set();
    const result = [];

    for (const raw of namesList.value.split(/[\r\n,;\t]+/)) {
        const trimmed = raw.trim();
        if (!trimmed) continue;

        const lastDot = trimmed.lastIndexOf('.');
        const clean = lastDot > 0 ? trimmed.substring(0, lastDot) : trimmed;
        const lower = clean.toLowerCase();

        if (clean.length > 0 && !seen.has(lower)) {
            seen.add(lower);
            result.push(clean);
        }
    }

    return result;
}

function matchesExtensionFilter(fileName, filter) {
    const lower = fileName.toLowerCase();
    switch (filter) {
        case 'arw':
            return lower.endsWith('.arw');
        case 'jpg':
            return lower.endsWith('.jpg') || lower.endsWith('.jpeg');
        case 'raw_jpg':
            return lower.endsWith('.arw') || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
        default:
            return true;
    }
}

function getUniqueName(name, usedNames) {
    const lower = name.toLowerCase();
    if (!usedNames.has(lower)) {
        usedNames.add(lower);
        return name;
    }

    const dotIndex = name.lastIndexOf('.');
    const base = dotIndex !== -1 ? name.slice(0, dotIndex) : name;
    const ext = dotIndex !== -1 ? name.slice(dotIndex) : '';
    let counter = 2;
    let candidate = `${base} (${counter})${ext}`;
    while (usedNames.has(candidate.toLowerCase())) {
        counter++;
        candidate = `${base} (${counter})${ext}`;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
}

async function scanDirectory(dirHandle, recursive, onFile) {
    for await (const entry of dirHandle.values()) {
        if (entry.kind === 'file') {
            onFile(entry);
        } else if (recursive && entry.kind === 'directory') {
            await scanDirectory(entry, true, onFile);
        }
    }
}

function addLog(message, type = 'info') {
    const div = document.createElement('div');
    div.className = `log-entry log-${type}`;
    div.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
    logs.appendChild(div);
    logs.scrollTop = logs.scrollHeight;
}

processBtn.addEventListener('click', runScan);

async function runScan() {
    const targetNames = getNamesArray();
    if (!directoryHandle || targetNames.length === 0) return;

    const targetSet = new Set(targetNames.map(n => n.toLowerCase()));
    const matchedTargets = new Set();
    const usedOutputNames = new Set();
    const recursive = recursiveScanInput.checked;
    const extFilter = extFilterSelect.value;

    foundFiles = [];
    resultsView.style.display = 'block';
    logs.innerHTML = '';
    exportOptions.style.display = 'none';
    processBtn.style.display = 'none';

    targetCountEl.textContent = targetNames.length;
    matchedCountEl.textContent = '0';
    foundCountEl.textContent = '0';
    progressFill.style.width = '0%';

    addLog(`Starting folder scan: ${directoryHandle.name}${recursive ? ' (including subfolders)' : ''}...`);

    try {
        await scanDirectory(directoryHandle, recursive, (entry) => {
            const fileName = entry.name;
            if (!matchesExtensionFilter(fileName, extFilter)) return;

            const lastDotIndex = fileName.lastIndexOf('.');
            const baseName = lastDotIndex > 0
                ? fileName.substring(0, lastDotIndex).toLowerCase()
                : fileName.toLowerCase();
            const fullNameLower = fileName.toLowerCase();

            let matchedKey = null;
            if (targetSet.has(baseName)) matchedKey = baseName;
            else if (targetSet.has(fullNameLower)) matchedKey = fullNameLower;

            if (matchedKey) {
                matchedTargets.add(matchedKey);
                const uniqueName = getUniqueName(fileName, usedOutputNames);
                foundFiles.push({ name: fileName, uniqueName, handle: entry });

                matchedCountEl.textContent = matchedTargets.size;
                foundCountEl.textContent = foundFiles.length;
                addLog(`Located: ${uniqueName !== fileName ? `${fileName} -> ${uniqueName}` : fileName}`, 'success');

                const progress = Math.min(100, (matchedTargets.size / targetNames.length) * 100);
                progressFill.style.width = `${progress}%`;
            }
        });

        const missingNames = targetNames.filter(n => !matchedTargets.has(n.toLowerCase()));
        addLog(`Scan complete. Matched ${matchedTargets.size}/${targetNames.length} target names (${foundFiles.length} files).`);

        if (missingNames.length > 0) {
            const preview = missingNames.slice(0, 20).join(', ');
            const suffix = missingNames.length > 20 ? ` (+${missingNames.length - 20} more)` : '';
            addLog(`Missing (${missingNames.length}): ${preview}${suffix}`, 'warning');
        }

        if (foundFiles.length > 0) {
            exportOptions.style.display = 'flex';
        } else {
            addLog('No matching files found.', 'error');
            processBtn.style.display = 'flex';
        }
    } catch (err) {
        addLog(`Error during scan: ${err.message}`, 'error');
        processBtn.style.display = 'flex';
    }
}

// DIRECT FOLDER EXPORT
exportFolderBtn.addEventListener('click', async () => {
    try {
        const status = await directoryHandle.requestPermission({ mode: 'readwrite' });
        if (status !== 'granted') {
            addLog("Write permission denied.", "error");
            return;
        }

        exportFolderBtn.disabled = true;
        const subFolderName = `Selected_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
        addLog(`Creating folder: ${subFolderName}...`);

        const newFolderHandle = await directoryHandle.getDirectoryHandle(subFolderName, { create: true });

        let copied = 0;
        for (const item of foundFiles) {
            try {
                const file = await item.handle.getFile();
                const newFileHandle = await newFolderHandle.getFileHandle(item.uniqueName, { create: true });
                const writable = await newFileHandle.createWritable();
                await writable.write(file);
                await writable.close();

                copied++;
                addLog(`Copied: ${item.uniqueName}`, 'success');
                progressFill.style.width = `${Math.round((copied / foundFiles.length) * 100)}%`;
            } catch (e) {
                addLog(`Error copying ${item.uniqueName}: ${e.message}`, 'error');
            }
        }

        addLog(`SUCCESS: Copied ${copied}/${foundFiles.length} files to: ${subFolderName}`, 'success');
        alert(`Finished! Files are in the folder: ${subFolderName}`);
    } catch (err) {
        addLog(`Export error: ${err.message}`, 'error');
    } finally {
        exportFolderBtn.disabled = false;
    }
});

// ZIP EXPORT
exportZipBtn.addEventListener('click', async () => {
    exportZipBtn.disabled = true;
    const originalText = exportZipBtn.innerHTML;
    exportZipBtn.innerHTML = '<i data-lucide="loader" class="spin"></i> Zipping...';
    lucide.createIcons({ root: exportZipBtn });

    try {
        const zip = new JSZip();
        for (const item of foundFiles) {
            const file = await item.handle.getFile();
            zip.file(item.uniqueName, file);
        }

        addLog("Generating ZIP package...");
        const content = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
        const url = URL.createObjectURL(content);
        const a = document.createElement('a');
        a.href = url;
        a.download = `selected_files_${new Date().getTime()}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        addLog("ZIP downloaded successfully.", "success");
    } catch (err) {
        addLog(`ZIP error: ${err.message}`, "error");
    } finally {
        exportZipBtn.disabled = false;
        exportZipBtn.innerHTML = originalText;
        lucide.createIcons({ root: exportZipBtn });
    }
});
