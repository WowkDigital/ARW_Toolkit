# ARW Toolkit 📸

[![Open Web App](https://img.shields.io/badge/Open%20Web%20App-Click%20Here-blueviolet?style=for-the-badge&logo=googlechrome&logoColor=white)](https://wowkdigital.github.io/ARW_Toolkit/)

A powerful, high-performance web toolset for photographers. Process Sony ARW files directly in your browser with zero server uploads.

## Features

### 1. ARW to JPG Extractor
- **Instant Extraction**: Grab high-quality JPEG previews embedded in Sony ARW (RAW) files.
- **Auto-Orientation & Quality Control**: Toggle Canvas auto-rotation and adjust JPEG quality (or disable rotation to keep the original embedded JPEG and EXIF untouched).
- **Direct Folder or ZIP Export**: Save extracted JPGs straight to a chosen folder (File System Access API) or download them as an uncompressed (`STORE`) ZIP archive.
- **Duplicate-Safe & Fast**: Processes files concurrently in Web Workers with live status icons and automatic filename deduplication.
- **100% Client-Side**: Your photos never leave your computer. Processing happens entirely in your RAM.

### 2. Quick File Selector
- **Flexible Name Matching**: Paste a list of file names separated by newlines, commas, semicolons, or tabs (from Excel, Lightroom, or a text file) with automatic deduplication.
- **Subfolder Scan & Extension Filter**: Optionally include subfolders and filter by `All files`, `ARW only`, `JPG / JPEG only`, or `ARW + JPG`.
- **Missing Files Report**: See matched target counts alongside any missing file names right in the scan log.
- **Direct Folder or ZIP Export**: Uses the modern **File System Access API** to copy matching files into a new folder, or downloads them as a `STORE` ZIP archive.

## Tests
Run the built-in Node unit tests for the TIFF/IFD parser:
```bash
npm test
```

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
