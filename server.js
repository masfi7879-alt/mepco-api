const express = require('express');
const cors = require('cors');
const puppeteer = require('puppeteer');

const app = express();
app.use(cors());
app.use(express.json());

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

async function solveCaptchaWithGemini(base64Image) {
    const apiHost = 'generativelanguage' + '.' + 'googleapis.com';
    const url = 'https://' + apiHost + '/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + GEMINI_API_KEY;
    
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents: [{
                parts: [
                    { text: "Read the exact characters/numbers shown in this captcha image. Reply ONLY with the characters, nothing else." },
                    { inline_data: { mime_type: "image/png", data: base64Image } }
                ]
            }]
        })
    });
    
    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return rawText.replace(/[^a-zA-Z0-9]/g, '').trim();
}

app.get('/', (req, res) => {
    res.send('MEPCO API Server Live Chal Raha Hai!');
});

app.get('/api/bill/:refNo', async (req, res) => {
    const rawRef = req.params.refNo.replace(/\s+/g, '').toUpperCase();
    if (!rawRef || (rawRef.length !== 14 && rawRef.length !== 15)) {
        return res.status(400).json({ error: 'Sahi 14-digit Reference Number aur Urban/Rural select karein.' });
    }

    const digits14 = rawRef.slice(0, 14);
    const areaCode = rawRef.length === 15 ? rawRef.slice(14, 15) : 'U';

    let browser;
    try {
        browser = await puppeteer.launch({
            headless: 'new',
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--single-process'
            ]
        });

        const page = await browser.newPage();
        await page.setViewport({ width: 1280, height: 900 });
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

        const pitcHost = 'bill' + '.' + 'pitc.com.pk';
        await page.goto('https://' + pitcHost + '/mepcobill', {
            waitUntil: 'networkidle2',
            timeout: 60000
        });

        const inputs = await page.$$('input[type="text"]');
        if (inputs.length >= 1) {
            await inputs[0].click({ clickCount: 3 });
            await inputs[0].type(digits14);
        }

        const selectEl = await page.$('select');
        if (selectEl) {
            await page.select('select', areaCode).catch(() => {});
        }

        const allImages = await page.$$('img');
        let captchaSolved = false;
        for (const img of allImages) {
            const box = await img.boundingBox();
            if (box && box.width >= 60 && box.width <= 320 && box.height >= 25 && box.height <= 120) {
                const captchaBase64 = await img.screenshot({ encoding: 'base64' });
                const solvedText = await solveCaptchaWithGemini(captchaBase64);

                if (solvedText && solvedText.length >= 3 && solvedText.length <= 8 && !['MEPCO', 'PITC'].includes(solvedText.toUpperCase())) {
                    if (inputs.length >= 2) {
                        await inputs[1].click({ clickCount: 3 });
                        await inputs[1].type(solvedText);
                        captchaSolved = true;
                        break;
                    }
                }
            }
        }

        if (captchaSolved) {
            await page.evaluate(() => {
                const btns = Array.from(document.querySelectorAll('button, input[type="submit"], input[type="button"]'));
                const searchBtn = btns.find(b => b.offsetParent !== null && (b.innerText || b.value || '').toLowerCase().includes('search'));
                if (searchBtn) searchBtn.click();
            });
            await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
        }

        await new Promise(r => setTimeout(r, 3000));

        const billScreenshot = await page.screenshot({ fullPage: true, encoding: 'base64' });
        await browser.close();

        res.json({
            success: true,
            reference: rawRef,
            billImage: `data:image/png;base64,${billScreenshot}`
        });

    } catch (error) {
        if (browser) await browser.close();
        res.status(500).json({
            success: false,
            error: 'Bill fetch nahi ho saka.',
            details: error.message
        });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`MEPCO Server chal raha hai port ${PORT} par`);
});
