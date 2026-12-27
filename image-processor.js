const ImageProcessor = {
    async convertArwToJpeg(file, options = {}) {
        const { autoRotate = true, quality = 0.95 } = options;
        const { offset, length, orientation } = await this.findJpegInArw(file);
        if (!offset || !length || offset + length > file.size) {
            throw new Error('No valid JPEG preview found inside ARW file.');
        }

        const soi = await this.readView(file, offset, 2);
        if (soi.getUint8(0) !== 0xff || soi.getUint8(1) !== 0xd8) {
            throw new Error('Embedded preview is not a valid JPEG.');
        }

        const jpegBlob = file.slice(offset, offset + length, 'image/jpeg');
        if (!autoRotate) {
            return jpegBlob;
        }

        return this.applyOrientation(jpegBlob, orientation, quality);
    },

    async readView(file, offset, length) {
        if (offset < 0 || length < 0 || offset + length > file.size) {
            throw new Error('Truncated TIFF data.');
        }
        return new DataView(await file.slice(offset, offset + length).arrayBuffer());
    },

    async findJpegInArw(file) {
        const header = await this.readView(file, 0, 8);
        const byteOrder = header.getUint16(0);
        const littleEndian = byteOrder === 0x4949;
        if ((byteOrder !== 0x4949 && byteOrder !== 0x4d4d) || header.getUint16(2, littleEndian) !== 42) {
            throw new Error('Invalid TIFF file format.');
        }

        const visited = new Set();
        let ifdOffset = header.getUint32(4, littleEndian);
        let result = { offset: 0, length: 0, orientation: 1 };

        while (ifdOffset) {
            const ifd = await this.findDataInIfd(file, ifdOffset, littleEndian, visited);
            if (ifd.length > result.length) result = ifd;
            if (ifd.orientation !== 1 && result.orientation === 1) result.orientation = ifd.orientation;
            ifdOffset = ifd.nextIfdOffset;
        }
        return result;
    },

    async findDataInIfd(file, ifdOffset, littleEndian, visited) {
        if (visited.has(ifdOffset)) {
            return { offset: 0, length: 0, orientation: 1, nextIfdOffset: 0 };
        }
        if (ifdOffset < 0 || ifdOffset + 2 > file.size) {
            throw new Error('Truncated TIFF data.');
        }
        visited.add(ifdOffset);

        // A small initial read usually contains the entire directory.
        let entries = await this.readView(file, ifdOffset, Math.min(4096, file.size - ifdOffset));
        const count = entries.getUint16(0, littleEndian);
        const nextOffsetPosition = 2 + count * 12;
        const directoryLength = nextOffsetPosition + 4;
        if (ifdOffset + directoryLength > file.size) {
            throw new Error('Truncated TIFF data.');
        }
        if (directoryLength > entries.byteLength) {
            entries = await this.readView(file, ifdOffset, directoryLength);
        }

        let offset = 0;
        let length = 0;
        let orientation = 1;
        for (let i = 0; i < count; i++) {
            const entry = 2 + i * 12;
            const tag = entries.getUint16(entry, littleEndian);
            if (tag === 0x0201) offset = entries.getUint32(entry + 8, littleEndian);
            if (tag === 0x0202) length = entries.getUint32(entry + 8, littleEndian);
            if (tag === 0x0112) orientation = entries.getUint16(entry + 8, littleEndian);
        }

        for (let i = 0; i < count; i++) {
            const entry = 2 + i * 12;
            if (entries.getUint16(entry, littleEndian) !== 0x014a) continue;

            const subCount = entries.getUint32(entry + 4, littleEndian);
            const value = entries.getUint32(entry + 8, littleEndian);
            if (!subCount || !value) continue;

            // Multiple SubIFD offsets are stored in a separate array.
            if (subCount > 1 && value + subCount * 4 > file.size) {
                throw new Error('Truncated TIFF data.');
            }
            const offsets = subCount > 1 ? await this.readView(file, value, subCount * 4) : null;
            for (let j = 0; j < subCount; j++) {
                const childOffset = offsets ? offsets.getUint32(j * 4, littleEndian) : value;
                if (!childOffset) continue;
                const child = await this.findDataInIfd(file, childOffset, littleEndian, visited);
                if (child.length > length) {
                    offset = child.offset;
                    length = child.length;
                    if (child.orientation !== 1) orientation = child.orientation;
                }
            }
        }

        return {
            offset,
            length,
            orientation,
            nextIfdOffset: nextOffsetPosition + 4 <= entries.byteLength
                ? entries.getUint32(nextOffsetPosition, littleEndian)
                : 0
        };
    },

    // Image rotation on Canvas based on Orientation flag
    async applyOrientation(imageBlob, orientation, quality = 0.95) {
        if (!(orientation >= 2 && orientation <= 8)) return imageBlob;

        const q = Math.min(1, Math.max(0.5, Number(quality) || 0.95));

        // Use createImageBitmap for hardware-accelerated decoding off the main thread
        const imgBitmap = await createImageBitmap(imageBlob);

        try {
            const canvas = typeof document === 'undefined'
                ? new OffscreenCanvas(1, 1)
                : document.createElement('canvas');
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

            if (typeof canvas.convertToBlob === 'function') {
                return await canvas.convertToBlob({ type: 'image/jpeg', quality: q });
            }

            return await new Promise((resolve, reject) => {
                canvas.toBlob((blob) => {
                    if (blob) resolve(blob);
                    else reject(new Error('Could not encode JPEG.'));
                }, 'image/jpeg', q);
            });
        } finally {
            // Immediately release graphic memory resources
            imgBitmap.close();
        }
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = ImageProcessor;
}
