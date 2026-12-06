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
        async convert(file) {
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
                        worker.postMessage(file);
                    });
                } catch {
                    worker.terminate();
                    worker = undefined;
                }
                if (result?.error) throw new Error(result.error);
                if (result?.jpeg) return result.jpeg;
            }
            return ImageProcessor.convertArwToJpeg(file);
        },
        close() {
            worker?.terminate();
        }
    };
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
const resetBtn = document.getElementById('reset-btn');

let filesToProcess = [];
const zip = new JSZip();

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

resetBtn.addEventListener('click', () => {
    location.reload();
});

async function handleFiles(files) {
    const arwFiles = Array.from(files).filter(f => f.name.toLowerCase().endsWith('.arw'));
    
    if (arwFiles.length === 0) {
        alert('Please select .ARW files');
        return;
    }

    filesToProcess = arwFiles;
    dropZone.style.display = 'none';
    processingView.style.display = 'block';
    totalCountEl.textContent = filesToProcess.length;

    processNext();
}

async function processNext() {
    let completedCount = 0;
    const totalFiles = filesToProcess.length;
    const concurrencyLimit = Math.min(totalFiles, navigator.hardwareConcurrency || 2, 4);
    
    // Initialize stats
    processedCountEl.textContent = "0";
    totalCountEl.textContent = totalFiles;
    processingSpeedEl.textContent = "0.0 img/s";

    // Add all files to the UI list immediately as pending/processing
    const fileItems = filesToProcess.map(file => {
        const itemEl = createFileListItem(file.name);
        fileList.appendChild(itemEl);
        return { file, itemEl };
    });

    let index = 0;
    const startTime = performance.now();

    async function processFiles(extractor) {
        while (index < totalFiles) {
            const currentIndex = index++;
            if (currentIndex >= totalFiles) break;
            
            const { file, itemEl } = fileItems[currentIndex];
            
            try {
                const jpegBlob = await extractor.convert(file);
                const jpgName = file.name.replace(/\.arw$/i, '.jpg');
                
                zip.file(jpgName, jpegBlob);
                updateFileStatus(itemEl, 'Ready', 'status-done', 'check-circle');
            } catch (error) {
                console.error(error);
                updateFileStatus(itemEl, 'Error', 'status-error', 'alert-circle');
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

    downloadBtn.disabled = false;
    lucide.createIcons();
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

function updateFileStatus(element, text, className, iconName) {
    const statusDiv = element.querySelector('.file-status');
    statusDiv.className = `file-status ${className}`;
    statusDiv.innerHTML = `
        <i data-lucide="${iconName}" size="16"></i>
        <span>${text}</span>
    `;
}

downloadBtn.addEventListener('click', async () => {
    downloadBtn.disabled = true;
    downloadBtn.innerHTML = '<i data-lucide="loader" class="spin"></i> Generating ZIP...';
    lucide.createIcons();

    const content = await zip.generateAsync({ type: 'blob' });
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
    lucide.createIcons();
});
