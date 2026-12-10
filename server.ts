import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Shared Gemini SDK client (server-side only)
let aiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

const SYSTEM_INSTRUCTION =
  'You are NOVA, an encouraging, calm, witty AI aviation co-pilot inside the 3D flight game SKYDRIFT. ' +
  'Respond in ONE crisp radio-comms sentence (10 to 20 words max). No markdown, no quotes, no emojis, no bullet points. ' +
  'Reference the exact telemetry or event given (altitude, airspeed, mode, landing smoothness, or near-miss).';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Simple in-memory rate guard & response cache per event key
  const responseCache = new Map<string, { text: string; ts: number }>();

  app.post('/api/nova', async (req, res) => {
    const body = req.body ?? {};
    const event = String(body.event ?? 'idle').slice(0, 48);
    const mode = String(body.mode ?? 'Free Flight').slice(0, 48);
    const aircraft = String(body.aircraft ?? 'Skylark').slice(0, 48);
    const speedKts = Math.round(Number(body.speedKts) || 0);
    const altitudeM = Math.round(Number(body.altitudeM) || 0);
    const detail = String(body.detail ?? '').slice(0, 120);

    const cacheKey = `${event}:${mode}:${aircraft}:${Math.floor(altitudeM / 120)}:${detail.slice(0, 24)}`;
    const cached = responseCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 90_000) {
      res.json({ text: cached.text, cached: true });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    try {
      const prompt =
        `Event: ${event}. Mode: ${mode}. Aircraft: ${aircraft}. ` +
        `Airspeed: ${speedKts} kts. Altitude: ${altitudeM} m. ` +
        (detail ? `Context: ${detail}. ` : '') +
        'Give a short tactical or encouraging co-pilot callout.';

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const text = (response.text ?? '').trim().replace(/^["']|["']$/g, '');
      if (!text) {
        res.status(502).json({ error: 'Empty response from Gemini API.' });
        return;
      }

      responseCache.set(cacheKey, { text, ts: Date.now() });
      if (responseCache.size > 120) {
        const oldestKey = responseCache.keys().next().value;
        if (oldestKey) responseCache.delete(oldestKey);
      }

      res.json({ text, cached: false });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gemini request failed';
      res.status(502).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SKYDRIFT server listening on http://localhost:${PORT}`);
  });
}

startServer();
