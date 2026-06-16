const fs = require('fs');

async function run() {
    const mod = await import('website-scraper');
    const scrape = mod.default;
    
    const options = {
        urls: ['http://example.com/'],
        directory: './test-scrape',
        recursive: true,
        maxRecursiveDepth: 1,
        ignoreErrors: true
    };
    
    console.log("Starting scrape...");
    try {
        await scrape(options);
        console.log("Done. Check test-scrape folder.");
    } catch (e) {
        console.error("Error:", e);
    }
}
run();
