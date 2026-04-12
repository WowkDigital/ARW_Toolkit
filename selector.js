const selectFolderBtn = document.getElementById('select-folder-btn');
const folderStatus = document.getElementById('folder-status');
const namesList = document.getElementById('names-list');
const processBtn = document.getElementById('process-btn');
const resultsView = document.getElementById('results-view');
const logs = document.getElementById('logs');
const targetCountEl = document.getElementById('target-count');
const foundCountEl = document.getElementById('found-count');
const progressFill = document.getElementById('progress-fill');
const exportOptions = document.getElementById('export-options');
const exportFolderBtn = document.getElementById('export-folder-btn');
const exportZipBtn = document.getElementById('export-zip-btn');

let directoryHandle = null;
let foundFiles = []; // Storage for { name, handle }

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
        console.error(err);
        folderStatus.textContent = "Failed to access folder.";
    }
});

namesList.addEventListener('input', checkReady);

function checkReady() {
    const names = getNamesArray();
    processBtn.disabled = !(directoryHandle && names.length > 0);
}

function getNamesArray() {
    return namesList.value
        .split('\n')
        .map(n => {
            const trimmed = n.trim();
            const lastDot = trimmed.lastIndexOf('.');
            if (lastDot !== -1 && lastDot > 0) {
                return trimmed.substring(0, lastDot);
            }
            return trimmed;
        })
        .filter(n => n.length > 0);
}

function addLog(message, type = 'info') {
    const div = document.createElement('div');
    div.className = `log-entry log-${type}`;
    div.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
    logs.appendChild(div);
    logs.scrollTop = logs.scrollHeight;
}

processBtn.addEventListener('click', async () => {
    const targetNames = getNamesArray();
    const targetSet = new Set(targetNames.map(n => n.toLowerCase()));
    
    foundFiles = [];
    resultsView.style.display = 'block';
    logs.innerHTML = '';
    exportOptions.style.display = 'none';
    processBtn.style.display = 'none';
    
    targetCountEl.textContent = targetNames.length;
    let foundCount = 0;
    foundCountEl.textContent = '0';
    progressFill.style.width = '0%';

    addLog(`Starting folder scan: ${directoryHandle.name}...`);
    
    try {
        for await (const entry of directoryHandle.values()) {
            if (entry.kind === 'file') {
                const fileName = entry.name;
                const lastDotIndex = fileName.lastIndexOf('.');
                const baseName = lastDotIndex !== -1 
                    ? fileName.substring(0, lastDotIndex).toLowerCase() 
                    : fileName.toLowerCase();
                
                if (targetSet.has(baseName) || targetSet.has(fileName.toLowerCase())) {
                    foundFiles.push({ name: fileName, handle: entry });
                    foundCount++;
                    foundCountEl.textContent = foundCount;
                    addLog(`Located: ${fileName}`, 'success');
                    
                    const progress = Math.min(100, (foundCount / targetNames.length) * 100);
                    progressFill.style.width = `${progress}%`;
                }
            }
        }

        addLog(`Scan complete. Located ${foundCount} out of ${targetNames.length} files.`);
        
        if (foundCount > 0) {
            exportOptions.style.display = 'flex';
        } else {
            addLog('No matching files found.', 'error');
            processBtn.style.display = 'flex';
        }

    } catch (err) {
        addLog(`Error during scan: ${err.message}`, 'error');
        processBtn.style.display = 'flex';
    }
});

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
                const newFileHandle = await newFolderHandle.getFileHandle(item.name, { create: true });
                const writable = await newFileHandle.createWritable();
                await writable.write(file);
                await writable.close();
                
                copied++;
                addLog(`Copied: ${item.name}`, 'success');
                progressFill.style.width = `${Math.round((copied / foundFiles.length) * 100)}%`;
            } catch (e) {
                addLog(`Error copying ${item.name}: ${e.message}`, 'error');
            }
        }

        addLog(`SUCCESS: All files copied to: ${subFolderName}`, 'success');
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
    lucide.createIcons();

    try {
        const zip = new JSZip();
        for (const item of foundFiles) {
            const file = await item.handle.getFile();
            zip.file(item.name, file);
        }
        
        addLog("Generating ZIP package...");
        const content = await zip.generateAsync({ type: 'blob' });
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
        lucide.createIcons();
    }
});
