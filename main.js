function createExtractor() {
    let worker;
    if (location.protocol !== 'file:' && typeof OffscreenCanvas !== 'undefined') {
        try {
            worker = new Worker('extract-worker.js');
        } catch {
            // Local extraction also works when workers are blocked.
        }
    }

    return {
        async convert(file, options = {}) {
            if (worker) {
                let result;
                try {
                    result = await new Promise((resolve, reject) => {
                        worker.onmessage = ({ data }) => resolve(data);
                        worker.onerror = (event) => {
                            event.preventDefault();
                            reject(new Error('Extraction worker failed.'));
                        };
                        worker.onmessageerror = reject;
                        worker.postMessage({ file, options });
                    });
                } catch {
                    worker.terminate();
                    worker = undefined;
                }
                if (result?.error) throw new Error(result.error);
                if (result?.jpeg) return result.jpeg;
            }
            return ImageProcessor.convertArwToJpeg(file, options);
        },
        close() {
            worker?.terminate();
        }
    };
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

// UI Logic
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const processingView = document.getElementById('processing-view');
const fileList = document.getElementById('file-list');
const totalCountEl = document.getElementById('total-count');
const processedCountEl = document.getElementById('processed-count');
const processingSpeedEl = document.getElementById('processing-speed');
const progressPercentEl = document.getElementById('progress-percent');
const progressFill = document.getElementById('progress-fill');
const downloadBtn = document.getElementById('download-btn');
const saveFolderBtn = document.getElementById('save-folder-btn');
const resetBtn = document.getElementById('reset-btn');
const autoRotateInput = document.getElementById('auto-rotate');
const jpegQualityInput = document.getElementById('jpeg-quality');
const qualityValueEl = document.getElementById('quality-value');
const qualityControlEl = document.getElementById('quality-control');

let filesToProcess = [];
let extractedFiles = [];
let zip = new JSZip();

if (!window.showDirectoryPicker) {
    saveFolderBtn.style.display = 'none';
}

function syncQualityState() {
    const enabled = autoRotateInput.checked;
    jpegQualityInput.disabled = !enabled;
    qualityControlEl.classList.toggle('is-disabled', !enabled);
    qualityValueEl.textContent = `${jpegQualityInput.value}%`;
}

autoRotateInput.addEventListener('change', syncQualityState);
jpegQualityInput.addEventListener('input', syncQualityState);
syncQualityState();

// Event Listeners
dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
});

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    handleFiles(e.dataTransfer.files);
});

fileInput.addEventListener('change', (e) => {
    handleFiles(e.target.files);
});

resetBtn.addEventListener('click', resetState);

function resetState() {
    filesToProcess = [];
    extractedFiles = [];
    zip = new JSZip();
    fileList.innerHTML = '';
    fileInput.value = '';
    processedCountEl.textContent = '0';
    totalCountEl.textContent = '0';
    processingSpeedEl.textContent = '0.0 img/s';
    progressPercentEl.textContent = '0%';
    progressFill.style.width = '0%';
    downloadBtn.disabled = true;
    saveFolderBtn.disabled = true;
    autoRotateInput.disabled = false;
    syncQualityState();
    processingView.style.display = 'none';
    dropZone.style.display = 'block';
}

async function handleFiles(files) {
    const arwFiles = Array.from(files).filter(f => f.name.toLowerCase().endsWith('.arw'));

    if (arwFiles.length === 0) {
        alert('Please select .ARW files');
        return;
    }

    filesToProcess = arwFiles;
    extractedFiles = [];
    zip = new JSZip();
    fileList.innerHTML = '';
    dropZone.style.display = 'none';
    processingView.style.display = 'block';
    downloadBtn.disabled = true;
    saveFolderBtn.disabled = true;
    totalCountEl.textContent = filesToProcess.length;

    processNext();
}

async function processNext() {
    let completedCount = 0;
    let successCount = 0;
    const usedNames = new Set();
    const totalFiles = filesToProcess.length;
    const concurrencyLimit = Math.min(totalFiles, navigator.hardwareConcurrency || 2, 4);
    const options = {
        autoRotate: autoRotateInput.checked,
        quality: Number(jpegQualityInput.value) / 100
    };

    autoRotateInput.disabled = true;
    jpegQualityInput.disabled = true;

    // Initialize stats
    processedCountEl.textContent = "0";
    totalCountEl.textContent = totalFiles;
    processingSpeedEl.textContent = "0.0 img/s";
    progressPercentEl.textContent = "0%";
    progressFill.style.width = "0%";

    // Add all files to the UI list immediately as pending/processing
    const fileItems = filesToProcess.map(file => {
        const itemEl = createFileListItem(file.name);
        fileList.appendChild(itemEl);
        return { file, itemEl };
    });

    if (typeof lucide !== 'undefined') {
        lucide.createIcons({ root: fileList });
    }

    let index = 0;
    const startTime = performance.now();

    async function processFiles(extractor) {
        while (index < totalFiles) {
            const currentIndex = index++;
            if (currentIndex >= totalFiles) break;

            const { file, itemEl } = fileItems[currentIndex];

            try {
                const jpegBlob = await extractor.convert(file, options);
                const rawJpgName = file.name.replace(/\.arw$/i, '.jpg');
                const jpgName = getUniqueName(rawJpgName, usedNames);

                zip.file(jpgName, jpegBlob);
                extractedFiles.push({ name: jpgName, blob: jpegBlob });
                successCount++;
                updateFileStatus(itemEl, jpgName !== rawJpgName ? `Ready (${jpgName})` : 'Ready', 'status-done', 'check-circle');
            } catch (error) {
                console.error(error);
                itemEl.title = error.message || 'Unknown error';
                updateFileStatus(itemEl, 'Error', 'status-error', 'alert-circle', error.message);
            }

            completedCount++;

            // Calculate elapsed time and average speed
            const elapsedSeconds = (performance.now() - startTime) / 1000;
            const imgPerSecond = elapsedSeconds > 0 ? (completedCount / elapsedSeconds).toFixed(1) : "0.0";

            // Update UI elements
            processedCountEl.textContent = completedCount;
            processingSpeedEl.textContent = `${imgPerSecond} img/s`;

            const percent = Math.round((completedCount / totalFiles) * 100);
            progressPercentEl.textContent = `${percent}%`;
            progressFill.style.width = `${percent}%`;
        }
    }

    // Each queue consumer reuses one Web Worker for its files.
    const workers = [];
    for (let i = 0; i < concurrencyLimit; i++) {
        const extractor = createExtractor();
        workers.push(processFiles(extractor).finally(() => extractor.close()));
    }

    await Promise.all(workers);

    const hasOutput = successCount > 0;
    downloadBtn.disabled = !hasOutput;
    if (window.showDirectoryPicker) {
        saveFolderBtn.disabled = !hasOutput;
    }
    autoRotateInput.disabled = false;
    syncQualityState();
}

function createFileListItem(name) {
    const div = document.createElement('div');
    div.className = 'file-item';
    div.innerHTML = `
        <div class="file-info">
            <i data-lucide="image" size="18"></i>
            <span class="file-name"></span>
        </div>
        <div class="file-status status-wait">
            <i data-lucide="loader" class="spin"></i>
            <span>Processing...</span>
        </div>
    `;
    div.querySelector('.file-name').textContent = name;
    return div;
}

function updateFileStatus(element, text, className, iconName, title = '') {
    const statusDiv = element.querySelector('.file-status');
    statusDiv.className = `file-status ${className}`;
    statusDiv.title = title;
    statusDiv.innerHTML = `
        <i data-lucide="${iconName}" size="16"></i>
        <span></span>
    `;
    statusDiv.querySelector('span').textContent = text;
    if (typeof lucide !== 'undefined') {
        lucide.createIcons({ root: statusDiv });
    }
}

saveFolderBtn.addEventListener('click', async () => {
    if (!window.showDirectoryPicker || extractedFiles.length === 0) return;

    let targetRoot;
    try {
        targetRoot = await window.showDirectoryPicker({ mode: 'readwrite' });
    } catch (err) {
        if (err?.name === 'AbortError') return;
        alert(`Failed to access folder: ${err.message}`);
        return;
    }

    const originalHtml = saveFolderBtn.innerHTML;
    saveFolderBtn.disabled = true;
    downloadBtn.disabled = true;
    saveFolderBtn.innerHTML = '<i data-lucide="loader" class="spin"></i> Saving...';
    lucide.createIcons({ root: saveFolderBtn });

    try {
        const subFolderName = `ARW_Export_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
        const subFolder = await targetRoot.getDirectoryHandle(subFolderName, { create: true });

        let saved = 0;
        for (const item of extractedFiles) {
            const fileHandle = await subFolder.getFileHandle(item.name, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(item.blob);
            await writable.close();
            saved++;
            progressFill.style.width = `${Math.round((saved / extractedFiles.length) * 100)}%`;
        }

        alert(`Saved ${saved} files to folder: ${subFolderName}`);
    } catch (err) {
        console.error(err);
        alert(`Error saving files: ${err.message}`);
    } finally {
        saveFolderBtn.disabled = false;
        downloadBtn.disabled = false;
        saveFolderBtn.innerHTML = originalHtml;
        lucide.createIcons({ root: saveFolderBtn });
    }
});

downloadBtn.addEventListener('click', async () => {
    if (extractedFiles.length === 0) return;

    downloadBtn.disabled = true;
    downloadBtn.innerHTML = '<i data-lucide="loader" class="spin"></i> Generating ZIP...';
    lucide.createIcons({ root: downloadBtn });

    const content = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    const url = URL.createObjectURL(content);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arw_jpg_export_${new Date().getTime()}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    downloadBtn.disabled = false;
    downloadBtn.innerHTML = '<i data-lucide="download"></i> Download ZIP Package';
    lucide.createIcons({ root: downloadBtn });
});
