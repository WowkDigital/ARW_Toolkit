importScripts('image-processor.js');

self.onmessage = async ({ data }) => {
    try {
        const file = data && data.file ? data.file : data;
        const options = data && data.options ? data.options : {};
        self.postMessage({ jpeg: await ImageProcessor.convertArwToJpeg(file, options) });
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
