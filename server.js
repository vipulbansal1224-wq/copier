const express = require('express');
const archiver = require('archiver');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const { HttpsProxyAgent } = require('https-proxy-agent');
const { HttpProxyAgent } = require('http-proxy-agent');
const puppeteerExtra = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteerExtra.use(StealthPlugin());

class PuppeteerStealthPlugin {
    apply(registerAction) {
        let browser;
        registerAction('beforeStart', async () => {
            browser = await puppeteerExtra.launch({
                headless: "new",
                args: ['--no-sandbox', '--disable-setuid-sandbox']
            });
        });

        registerAction('afterResponse', async ({response}) => {
            const contentType = response.headers['content-type'] || response.headers['Content-Type'];
            const isHtml = contentType && contentType.split(';')[0] === 'text/html';
            if (isHtml) {
                const url = response.url;
                const page = await browser.newPage();
                try {
                    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
                    
                    // scroll to bottom to load lazy images
                    await page.evaluate(async () => {
                        await new Promise((resolve) => {
                            let totalHeight = 0;
                            const distance = 100;
                            const timer = setInterval(() => {
                                const scrollHeight = document.body.scrollHeight;
                                window.scrollBy(0, distance);
                                totalHeight += distance;
                                if(totalHeight >= scrollHeight - window.innerHeight){
                                    clearInterval(timer);
                                    resolve();
                                }
                            }, 100);
                        });
                    });
                    
                    const content = await page.content();
                    return Buffer.from(content).toString('binary');
                } catch (e) {
                    console.error('Puppeteer plugin error:', e);
                    return response.body;
                } finally {
                    await page.close();
                }
            } else {
                return response.body;
            }
        });

        registerAction('afterFinish', async () => {
            if (browser) await browser.close();
        });
    }
}

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static('public'));
app.use('/downloads', express.static('downloads'));

// Ensure temp and downloads directories exist
const tempDir = path.join(__dirname, 'temp');
const downloadsDir = path.join(__dirname, 'downloads');
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);
if (!fs.existsSync(downloadsDir)) fs.mkdirSync(downloadsDir);

// Fetch Current IP Info
app.get('/api/ip-info', async (req, res) => {
    try {
        const response = await axios.get('http://ip-api.com/json');
        res.json({
            ip: response.data.query,
            country: response.data.country,
            city: response.data.city
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch IP info' });
    }
});

// Helper to get a working random proxy
async function getWorkingProxy() {
    try {
        // Fetch a list of free HTTP proxies
        const proxyListUrl = 'https://raw.githubusercontent.com/TheSpeedX/SOCKS-List/master/http.txt';
        const response = await axios.get(proxyListUrl);
        const proxies = response.data.split('\n').filter(p => p.trim() !== '');

        // Try up to 5 random proxies
        for (let i = 0; i < 5; i++) {
            const randomProxy = proxies[Math.floor(Math.random() * proxies.length)];
            const proxyUrl = `http://${randomProxy}`;
            
            try {
                // Test the proxy by checking its IP
                const agent = new HttpProxyAgent(proxyUrl);
                const testRes = await axios.get('http://ip-api.com/json', { 
                    httpAgent: agent, 
                    httpsAgent: new HttpsProxyAgent(proxyUrl),
                    timeout: 5000 
                });
                
                if (testRes.data && testRes.data.query) {
                    return {
                        url: proxyUrl,
                        ip: testRes.data.query,
                        country: testRes.data.country,
                        city: testRes.data.city
                    };
                }
            } catch (err) {
                // Proxy failed, try next
                continue;
            }
        }
    } catch (e) {
        console.error("Failed to fetch proxy list", e);
    }
    return null;
}

app.post('/api/clone', async (req, res) => {
    const { url, useProxy, deepClone, maxDepth, useBrowser } = req.body;

    if (!url) {
        return res.status(400).json({ error: 'URL is required' });
    }

    try {
        const id = uuidv4();
        const cloneDir = path.join(tempDir, id);
        const zipFile = path.join(downloadsDir, `${id}.zip`);

        let usedProxy = null;
        let requestOptions = {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
        };

        if (useProxy) {
            const workingProxy = await getWorkingProxy();
            if (!workingProxy) {
                return res.status(500).json({ error: 'Could not find a working free proxy. Please try again or disable the proxy.' });
            }
            usedProxy = workingProxy;
            // website-scraper v4 uses request library which accepts a `proxy` string
            requestOptions.proxy = workingProxy.url;
        }

        const options = {
            urls: [url],
            directory: cloneDir,
            sources: [
                {selector: 'img', attr: 'src'},
                {selector: 'link[rel="stylesheet"]', attr: 'href'},
                {selector: 'script', attr: 'src'}
            ],
            request: requestOptions,
            ignoreErrors: true
        };

        // Add deep crawling options if requested
        if (deepClone) {
            options.recursive = true;
            options.maxRecursiveDepth = parseInt(maxDepth, 10) || 1;
        }

        if (useBrowser) {
            options.plugins = [new PuppeteerStealthPlugin()];
        }

        // Dynamically import website-scraper
        const mod = await import('website-scraper');
        const scrape = mod.default;

        await scrape(options);

        // Zip the cloned directory
        const output = fs.createWriteStream(zipFile);
        const archive = archiver('zip', { zlib: { level: 9 } });

        output.on('close', () => {
            fs.rmSync(cloneDir, { recursive: true, force: true });
            
            res.json({ 
                success: true, 
                downloadUrl: `/downloads/${id}.zip`,
                message: 'Website cloned successfully!',
                proxyUsed: usedProxy
            });
        });

        archive.on('error', (err) => { throw err; });
        archive.pipe(output);
        archive.directory(cloneDir, false);
        archive.finalize();

    } catch (error) {
        console.error('Error cloning website:', error);
        res.status(500).json({ error: 'Failed to clone the website.' });
    }
});

app.listen(PORT, () => {
    console.log(`Server is running at http://localhost:${PORT}`);
});
