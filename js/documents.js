/*
 * documents.js: turns a file the user picks into plain text, inside the browser.
 * The file itself is never uploaded. PDFs are read with PDF.js, which is fetched only
 * when someone opens a PDF.
 */
(function (root) {
  'use strict';

  const LIMITS = {
    fileBytes: 5 * 1024 * 1024,
    pdfPages: 100,
    chars: 400000,
  };
  const LIMITS_TEXT = 'PDF or text, up to 5 MB, 100 PDF pages and 400,000 characters.';

  // API keys live on this page, so third-party code is pinned to one version and its hash is
  // checked before it runs. To upgrade: change the version and recompute both hashes
  // (openssl dgst -sha384 -binary FILE | base64).
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/';
  const PDFJS_FILES = {
    main: ['pdf.min.mjs', 'sha384-8Nzt4NtLKsO5Ksqwrdc+JzLh0297H8590bi0lcBPKcMRxReio/DNZsRsiBMZydqe'],
    worker: ['pdf.worker.min.mjs', 'sha384-h2OX4gf3I6e1sZFfB/7wpAKzqaygzUba1e7GWT5x1gZqWrNDRIrSERQHlEFPSfu+'],
  };

  /** Carries a message that is safe to show to the user. */
  class DocumentError extends Error {
    constructor(message) {
      super(message);
      this.name = 'DocumentError';
    }
  }

  let pdfjsPromise = null;
  function loadPdfjs() {
    if (!pdfjsPromise) {
      const fetchVerified = async ([file, integrity]) => {
        const res = await fetch(PDFJS + file, { integrity });
        if (!res.ok) throw new Error(`PDF.js download failed: ${res.status}`);
        return URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
      };
      pdfjsPromise = Promise.all([fetchVerified(PDFJS_FILES.main), fetchVerified(PDFJS_FILES.worker)])
        .then(async ([mainUrl, workerUrl]) => {
          const pdfjs = await import(mainUrl);
          pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
          return pdfjs;
        })
        .catch((err) => {
          pdfjsPromise = null; // let the next attempt retry
          console.error(err);
          throw new DocumentError('Couldn\u2019t load the PDF reader. Check your connection, or paste the text instead.');
        });
    }
    return pdfjsPromise;
  }

  /** PDF.js returns positioned snippets. hasEOL marks where a printed line ends. */
  function pageText(items) {
    return items.map((it) => (it.str || '') + (it.hasEOL ? '\n' : '')).join('')
      .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  const isPdf = (bytes) => new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-');

  function decodeText(bytes) {
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    const text = new TextDecoder(encoding).decode(bytes);
    if (text.includes('\u0000')) {
      throw new DocumentError('That isn\u2019t a PDF or text file. For Word files, save as PDF or paste the text.');
    }
    return text.replace(/\r\n?/g, '\n');
  }

  function checkLength(text) {
    if (text.length > LIMITS.chars) {
      throw new DocumentError(`That document has ${text.length.toLocaleString('en-US')} characters. The limit is ${LIMITS.chars.toLocaleString('en-US')}. Use a shorter one.`);
    }
  }

  async function readPdf(bytes, onProgress) {
    const pdfjs = await loadPdfjs();
    const task = pdfjs.getDocument({ data: bytes });
    try {
      const pdf = await task.promise;
      if (pdf.numPages > LIMITS.pdfPages) {
        throw new DocumentError(`That PDF has ${pdf.numPages} pages. The limit is ${LIMITS.pdfPages}.`);
      }
      const pages = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        onProgress(`Reading page ${n} of ${pdf.numPages}\u2026`);
        const page = await pdf.getPage(n);
        pages.push(pageText((await page.getTextContent()).items));
        page.cleanup();
      }
      const text = pages.filter(Boolean).join('\n\n');
      if (!text) throw new DocumentError('No text found in that PDF. It may be a scan, which is a picture of text. Try one where you can select the words.');
      return { text, pages: pdf.numPages };
    } catch (err) {
      if (err instanceof DocumentError) throw err;
      if (err && err.name === 'PasswordException') throw new DocumentError('That PDF is locked with a password. Remove the password and try again.');
      console.error(err);
      throw new DocumentError('Couldn\u2019t read that PDF. The file may be damaged.');
    } finally {
      await task.destroy();
    }
  }

  /** Returns { name, text, pages }. pages is null for text files. Throws DocumentError. */
  async function readDocument(file, onProgress = () => {}) {
    if (file.size > LIMITS.fileBytes) {
      throw new DocumentError(`That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${LIMITS.fileBytes / 1024 / 1024} MB.`);
    }
    onProgress(`Reading ${file.name}\u2026`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Check the content, not the extension: files are often misnamed.
    const doc = isPdf(bytes) ? await readPdf(bytes, onProgress) : { text: decodeText(bytes).trim(), pages: null };
    if (!doc.text) throw new DocumentError('That file is empty.');
    checkLength(doc.text);
    return { name: file.name, ...doc };
  }

  /** Smallest comfortable chunk size (in words) that keeps a document under maxChunks. */
  function suggestChunkSize(text, maxChunks) {
    const words = text.split(/\s+/).filter(Boolean).length;
    for (let size = 80; size < 200; size += 20) {
      if (words / (size - overlapFor(size)) < maxChunks) return size;
    }
    return 200;
  }
  const overlapFor = (size) => Math.round(size / 6);

  const api = { LIMITS, LIMITS_TEXT, DocumentError, readDocument, pageText, suggestChunkSize, overlapFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Documents = api;
})(typeof window !== 'undefined' ? window : globalThis);
