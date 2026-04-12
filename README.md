# ARW Toolkit 📸

[![Open Web App](https://img.shields.io/badge/Open%20Web%20App-Click%20Here-blueviolet?style=for-the-badge&logo=googlechrome&logoColor=white)](https://wowkdigital.github.io/ARW_Toolkit/)

A powerful, high-performance web toolset for photographers. Process Sony ARW files directly in your browser with zero server uploads.

## Features

### 1. ARW to JPG Extractor
- **Instant Extraction**: Grab high-quality JPEG previews embedded in Sony ARW (RAW) files.
- **Auto-Orientation**: Automatically detects EXIF orientation flags and rotates images correctly using Canvas API.
- **Batch Processing**: Process multiple files at once and download them as a single ZIP archive.
- **100% Client-Side**: Your photos never leave your computer. Processing happens entirely in your RAM.

### 2. Quick File Selector
- **Name-Based Matching**: Paste a list of file names (from Excel, Lightroom, or a text file), and the tool will find them for you.
- **Direct Folder Export**: Uses the modern **File System Access API** to create a new folder on your disk and copy matching files directly into it.
- **Extension Agnostic**: Automatically matches names regardless of file extensions (.ARW, .jpg, .png, etc.).

## Getting Started

Since this is a vanilla web application, there is no building required!

### Option 1: Direct Open
Simply open `index.html` in any modern web browser (Chrome or Edge recommended for File System Access features).

### Option 2: Local Server (Recommended)
If you have Node.js installed, you can run a local server for better performance with modern APIs:
```bash
npm install
npm start
```
The app will be available at `http://localhost:3000`.

## Tech Stack
- **Languages**: HTML5, Vanilla CSS, JavaScript (ES6+)
- **Libraries**: 
  - [JSZip](https://stuk.github.io/jszip/) for archive generation.
  - [Lucide Icons](https://lucide.dev/) for the interface.
- **APIs**:
  - [File System Access API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_Access_API) for direct folder access.
  - [Canvas API](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API) for image transformations.

## License
MIT License - feel free to use it for your own photography workflow!

---
Created with ❤️ by Antigravity
