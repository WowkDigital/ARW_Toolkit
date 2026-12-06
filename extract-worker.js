importScripts('image-processor.js');

self.onmessage = async ({ data: file }) => {
    try {
        self.postMessage({ jpeg: await ImageProcessor.convertArwToJpeg(file) });
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
