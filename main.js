const ImageProcessor = {
    // Main function called for an ARW file
    async convertArwToJpeg(file) { 
        const arrayBuffer = await file.arrayBuffer(); 
        const tiffData = this.findJpegInArw(arrayBuffer); 
        
        if (tiffData.offset > 0 && tiffData.length > 0) { 
            const jpegBuffer = arrayBuffer.slice(tiffData.offset, tiffData.offset + tiffData.length); 
            const blob = new Blob([jpegBuffer], { type: 'image/jpeg' }); 
            // Apply rotation based on EXIF to prevent incorrect orientation
            return await this.applyOrientation(blob, tiffData.orientation); 
        } else { 
            throw new Error('No JPEG preview found inside ARW file.'); 
        } 
    },

    // Parse TIFF/ARW structure looking for embedded JPEG
    findJpegInArw(arrayBuffer) { 
        const dataView = new DataView(arrayBuffer); 
        const isLittleEndian = dataView.getUint16(0, false) === 0x4949; // 'II' (Intel)
        
        if (dataView.getUint16(2, isLittleEndian) !== 42) throw new Error('Invalid TIFF file format.'); 
        
        let ifdOffset = dataView.getUint32(4, isLittleEndian); 
        let result = { offset: 0, length: 0, orientation: 1 }; 
        
        while (ifdOffset !== 0) { 
            const ifdResult = this.findDataInIfd(dataView, ifdOffset, isLittleEndian); 
            if (ifdResult.length > result.length) { 
                result = { ...result, ...ifdResult }; 
            } 
            if (ifdResult.orientation !== 1 && result.orientation === 1) { 
                result.orientation = ifdResult.orientation; 
            } 
            ifdOffset = ifdResult.nextIfdOffset; 
        } 
        return result; 
    },

    // Helper function to scan IFD directories
    findDataInIfd(dataView, ifdOffset, isLittleEndian) { 
        let jpegOffset = 0, jpegLength = 0, orientation = 1; 
        const numEntries = dataView.getUint16(ifdOffset, isLittleEndian); 
        
        for (let i = 0; i < numEntries; i++) { 
            const entryOffset = ifdOffset + 2 + (i * 12); 
            const tag = dataView.getUint16(entryOffset, isLittleEndian); 
            
            // SubIFDs tag
            if (tag === 0x014A) { 
                const subIfdOffset = dataView.getUint32(entryOffset + 8, isLittleEndian); 
                const subResult = this.findDataInIfd(dataView, subIfdOffset, isLittleEndian); 
                if (subResult.length > jpegLength) { 
                    jpegOffset = subResult.offset; 
                    jpegLength = subResult.length; 
                    if (subResult.orientation !== 1) orientation = subResult.orientation; 
                } 
            } 
            
            if (tag === 0x0201) jpegOffset = dataView.getUint32(entryOffset + 8, isLittleEndian); 
            if (tag === 0x0202) jpegLength = dataView.getUint32(entryOffset + 8, isLittleEndian); 
            if (tag === 0x0112) orientation = dataView.getUint16(entryOffset + 8, isLittleEndian); 
        } 
        
        const nextIfdOffset = dataView.getUint32(ifdOffset + 2 + (numEntries * 12), isLittleEndian); 
        return { offset: jpegOffset, length: jpegLength, orientation: orientation, nextIfdOffset: nextIfdOffset }; 
    },

    // Image rotation on Canvas based on Orientation flag
    async applyOrientation(imageBlob, orientation) {
        if (orientation === 1) return imageBlob;

        // Use createImageBitmap for hardware-accelerated decoding off the main thread
        const imgBitmap = await createImageBitmap(imageBlob);
        
        try {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            
            const width = imgBitmap.width;
            const height = imgBitmap.height;

            if (orientation > 4 && orientation < 9) {
                canvas.width = height;
                canvas.height = width;
            } else {
                canvas.width = width;
                canvas.height = height;
            }

            switch (orientation) {
                case 2: ctx.transform(-1, 0, 0, 1, width, 0); break;
                case 3: ctx.transform(-1, 0, 0, -1, width, height); break;
                case 4: ctx.transform(1, 0, 0, -1, 0, height); break;
                case 5: ctx.transform(0, 1, 1, 0, 0, 0); break;
                case 6: ctx.transform(0, 1, -1, 0, height, 0); break;
                case 7: ctx.transform(0, -1, -1, 0, height, width); break;
                case 8: ctx.transform(0, -1, 1, 0, 0, width); break;
            }

            ctx.drawImage(imgBitmap, 0, 0);
            
            return new Promise((resolve) => {
                canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.95);
            });
        } finally {
            // Immediately release graphic memory resources
            imgBitmap.close();
        }
    }
};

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
    // Determine optimal concurrency (number of files processed simultaneously)
    // Clamped between 1 and 6 to avoid browser tab crashes due to RAM limitations with large RAW files
    const concurrencyLimit = Math.max(1, Math.min(navigator.hardwareConcurrency || 4, 6));
    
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

    async function worker() {
        while (index < totalFiles) {
            const currentIndex = index++;
            if (currentIndex >= totalFiles) break;
            
            const { file, itemEl } = fileItems[currentIndex];
            
            try {
                const jpegBlob = await ImageProcessor.convertArwToJpeg(file);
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

    // Spawn concurrent workers
    const workers = [];
    for (let i = 0; i < concurrencyLimit; i++) {
        workers.push(worker());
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
            <span class="file-name">${name}</span>
        </div>
        <div class="file-status status-wait">
            <i data-lucide="loader" class="spin"></i>
            <span>Processing...</span>
        </div>
    `;
    return div;
}

function updateFileStatus(element, text, className, iconName) {
    const statusDiv = element.querySelector('.file-status');
    statusDiv.className = `file-status ${className}`;
    statusDiv.innerHTML = `
        <i data-lucide="${iconName}" size="16"></i>
        <span>${text}</span>
    `;
    lucide.createIcons();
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
