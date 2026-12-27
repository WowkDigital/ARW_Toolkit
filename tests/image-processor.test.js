const { test } = require('node:test');
const assert = require('node:assert/strict');
const ImageProcessor = require('../image-processor.js');

function writeIfdEntry(view, offset, tag, type, count, value, littleEndian) {
    view.setUint16(offset, tag, littleEndian);
    view.setUint16(offset + 2, type, littleEndian);
    view.setUint32(offset + 4, count, littleEndian);
    if (type === 3 && count === 1) {
        view.setUint16(offset + 8, value, littleEndian);
    } else {
        view.setUint32(offset + 8, value, littleEndian);
    }
}

function buildTiffWithJpeg({ littleEndian = true, orientation = 1, jpegBytes }) {
    const ifdOffset = 8;
    const entryCount = 3;
    const jpegOffset = ifdOffset + 2 + entryCount * 12 + 4;
    const buffer = new ArrayBuffer(jpegOffset + jpegBytes.length);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);

    view.setUint16(0, littleEndian ? 0x4949 : 0x4d4d, false);
    view.setUint16(2, 42, littleEndian);
    view.setUint32(4, ifdOffset, littleEndian);

    view.setUint16(ifdOffset, entryCount, littleEndian);
    writeIfdEntry(view, ifdOffset + 2, 0x0112, 3, 1, orientation, littleEndian);
    writeIfdEntry(view, ifdOffset + 14, 0x0201, 4, 1, jpegOffset, littleEndian);
    writeIfdEntry(view, ifdOffset + 26, 0x0202, 4, 1, jpegBytes.length, littleEndian);
    view.setUint32(ifdOffset + 38, 0, littleEndian);

    bytes.set(jpegBytes, jpegOffset);
    return new Blob([buffer]);
}

function buildBigEndianTiffWithSubIfd(smallJpeg, largeJpeg) {
    const littleEndian = false;
    const ifd0Offset = 8;
    const ifd0Len = 2 + 2 * 12 + 4;
    const subIfdOffset = ifd0Offset + ifd0Len;
    const subIfdLen = 2 + 2 * 12 + 4;
    const smallOffset = subIfdOffset + subIfdLen;
    const largeOffset = smallOffset + smallJpeg.length;
    const buffer = new ArrayBuffer(largeOffset + largeJpeg.length);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);

    view.setUint16(0, 0x4d4d, false);
    view.setUint16(2, 42, littleEndian);
    view.setUint32(4, ifd0Offset, littleEndian);

    // IFD0 contains small JPEG and SubIFD pointer
    view.setUint16(ifd0Offset, 3, littleEndian);
    const newSubIfdOffset = ifd0Offset + 2 + 3 * 12 + 4;
    const newSmallOffset = newSubIfdOffset + subIfdLen;
    const newLargeOffset = newSmallOffset + smallJpeg.length;

    const finalBuffer = new ArrayBuffer(newLargeOffset + largeJpeg.length);
    const v = new DataView(finalBuffer);
    const b = new Uint8Array(finalBuffer);

    v.setUint16(0, 0x4d4d, false);
    v.setUint16(2, 42, littleEndian);
    v.setUint32(4, ifd0Offset, littleEndian);

    v.setUint16(ifd0Offset, 3, littleEndian);
    writeIfdEntry(v, ifd0Offset + 2, 0x0201, 4, 1, newSmallOffset, littleEndian);
    writeIfdEntry(v, ifd0Offset + 14, 0x0202, 4, 1, smallJpeg.length, littleEndian);
    writeIfdEntry(v, ifd0Offset + 26, 0x014a, 4, 1, newSubIfdOffset, littleEndian);
    v.setUint32(ifd0Offset + 38, 0, littleEndian);

    v.setUint16(newSubIfdOffset, 2, littleEndian);
    writeIfdEntry(v, newSubIfdOffset + 2, 0x0201, 4, 1, newLargeOffset, littleEndian);
    writeIfdEntry(v, newSubIfdOffset + 14, 0x0202, 4, 1, largeJpeg.length, littleEndian);
    v.setUint32(newSubIfdOffset + 26, 0, littleEndian);

    b.set(smallJpeg, newSmallOffset);
    b.set(largeJpeg, newLargeOffset);

    void buffer;
    void view;
    void bytes;
    return new Blob([finalBuffer]);
}

test('extracts exact JPEG bytes from little-endian TIFF with orientation 1', async () => {
    const expected = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);
    const arw = buildTiffWithJpeg({ littleEndian: true, orientation: 1, jpegBytes: expected });

    const blob = await ImageProcessor.convertArwToJpeg(arw);
    const actual = new Uint8Array(await blob.arrayBuffer());
    assert.deepEqual(actual, expected);
    assert.equal(blob.type, 'image/jpeg');
});

test('selects the larger JPEG preview from SubIFD in big-endian TIFF', async () => {
    const smallJpeg = new Uint8Array([0xff, 0xd8, 1, 0xff, 0xd9]);
    const largeJpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 4, 5, 6, 7, 8, 0xff, 0xd9]);
    const arw = buildBigEndianTiffWithSubIfd(smallJpeg, largeJpeg);

    const blob = await ImageProcessor.convertArwToJpeg(arw);
    const actual = new Uint8Array(await blob.arrayBuffer());
    assert.deepEqual(actual, largeJpeg);
});

test('returns raw JPEG bytes untouched when autoRotate is false', async () => {
    const expected = new Uint8Array([0xff, 0xd8, 9, 8, 7, 6, 0xff, 0xd9]);
    const arw = buildTiffWithJpeg({ littleEndian: true, orientation: 6, jpegBytes: expected });

    const blob = await ImageProcessor.convertArwToJpeg(arw, { autoRotate: false });
    const actual = new Uint8Array(await blob.arrayBuffer());
    assert.deepEqual(actual, expected);
});

test('throws on invalid TIFF header', async () => {
    const invalid = new Blob([new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])]);
    await assert.rejects(() => ImageProcessor.convertArwToJpeg(invalid), {
        message: 'Invalid TIFF file format.'
    });
});

test('throws on truncated or out-of-bounds IFD offset', async () => {
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    view.setUint16(0, 0x4949, false);
    view.setUint16(2, 42, true);
    view.setUint32(4, 9999, true);

    await assert.rejects(() => ImageProcessor.convertArwToJpeg(new Blob([buffer])), {
        message: 'Truncated TIFF data.'
    });
});

test('throws when embedded payload does not start with JPEG SOI marker', async () => {
    const fakePayload = new Uint8Array([0x00, 0x01, 0x02, 0x03]);
    const arw = buildTiffWithJpeg({ littleEndian: true, orientation: 1, jpegBytes: fakePayload });

    await assert.rejects(() => ImageProcessor.convertArwToJpeg(arw), {
        message: 'Embedded preview is not a valid JPEG.'
    });
});
