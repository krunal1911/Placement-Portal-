let cachedPdfParseLib = null;

function ensureDomPolyfills() {
    // Serverless Linux runtimes (e.g., Vercel) lack browser DOMMatrix required by pdfjs-dist at load time
    if (typeof globalThis.DOMMatrix === "undefined") {
        globalThis.DOMMatrix = class DOMMatrix {
            constructor(init) {
                const arr = Array.isArray(init) && init.length >= 6 ? init : [1, 0, 0, 1, 0, 0];
                this.a = arr[0];
                this.b = arr[1];
                this.c = arr[2];
                this.d = arr[3];
                this.e = arr[4];
                this.f = arr[5];
            }
        };
    }
}

/**
 * Extract plain text from a PDF Buffer across pdf-parse v1 and v2 APIs.
 * Lazy-loads pdf-parse so serverless cold starts never fail on unused routes.
 * @param {Buffer} buffer
 * @returns {Promise<string>}
 */
async function extractPdfText(buffer) {
    if (!buffer || !buffer.length) return "";

    if (!cachedPdfParseLib) {
        ensureDomPolyfills();
        cachedPdfParseLib = require("pdf-parse");
    }

    if (typeof cachedPdfParseLib === "function") {
        const parsed = await cachedPdfParseLib(buffer);
        return (parsed && parsed.text) ? parsed.text : "";
    }

    if (cachedPdfParseLib && typeof cachedPdfParseLib.PDFParse === "function") {
        const parser = new cachedPdfParseLib.PDFParse({ data: buffer });
        try {
            const parsed = await parser.getText();
            return (parsed && parsed.text) ? parsed.text : "";
        } finally {
            await parser.destroy().catch(() => {});
        }
    }

    throw new Error("Unsupported pdf-parse module export");
}

module.exports = extractPdfText;
