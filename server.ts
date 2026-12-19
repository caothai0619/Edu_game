import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import {
  BATTERY_FALLBACK_MESSAGE,
  parseTutorResponse,
  TUTOR_SYSTEM_INSTRUCTION,
  type TutorHistoryMessage,
} from './src/game/aiTutor';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;

function resolveGeminiApiKey(): string | null {
  const raw = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return raw;
}

function sanitizeHistory(raw: unknown): TutorHistoryMessage[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: TutorHistoryMessage[] = [];
  for (const item of raw.slice(-6)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const role = rec.role === 'user' || rec.role === 'assistant' ? rec.role : null;
    const text = typeof rec.text === 'string' ? rec.text.trim().slice(0, 800) : '';
    if (role && text) {
      cleaned.push({ role, text });
    }
  }
  return cleaned;
}

function isRetryableStatus(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: number }).status;
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateTutorText(ai: GoogleGenAI, promptText: string): Promise<string | null> {
  let lastError: unknown = null;

  for (const model of GEMINI_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const interaction = await ai.interactions.create({
          model,
          input: promptText,
          system_instruction: TUTOR_SYSTEM_INSTRUCTION,
          store: false,
        });
        const text = interaction.output_text?.trim();
        if (text) return text;
        return null;
      } catch (err) {
        lastError = err;
        if (attempt === 0 && isRetryableStatus(err)) {
          await sleep(400);
          continue;
        }
        break;
      }
    }
  }

  if (lastError) {
    throw lastError;
  }
  return null;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // =========================================================================
  // GEMINI AI TUTOR ROUTE
  // =========================================================================

  app.post('/api/tutor', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const message =
        typeof body.message === 'string' ? body.message.trim().slice(0, 600) : '';
      const contextSummary =
        typeof body.contextSummary === 'string'
          ? body.contextSummary.trim().slice(0, 2000)
          : '';
      const history = sanitizeHistory(body.history);

      if (!message) {
        res.status(400).json({ error: 'Tin nhắn không được để trống.' });
        return;
      }

      const apiKey = resolveGeminiApiKey();
      if (!apiKey) {
        res.status(503).json({
          error: 'missing_api_key',
          reply: BATTERY_FALLBACK_MESSAGE,
          category: 'GOI_Y',
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const historyBlock =
        history.length > 0
          ? history
              .map((h) => `${h.role === 'user' ? 'Học sinh' : 'Rô-bốt Phụ Bếp'}: ${h.text}`)
              .join('\n')
          : '(Chưa có hội thoại trước đó)';

      const promptText = [
        '=== NGỮ CẢNH BÀN BẾP HIỆN TẠI (CHỈ ĐỂ RÔ-BỐT QUAN SÁT, CẤM LỘ ĐÁP ÁN) ===',
        contextSummary || 'Đang ở gian bếp Quán Ăn Siêu Tốc.',
        '',
        '=== LỊCH SỬ TRÒ CHUYỆN GẦN NHẤT ===',
        historyBlock,
        '',
        '=== CÂU HỎI MỚI NHẤT CỦA HỌC SINH ===',
        message,
      ].join('\n');

      const rawOutput = await generateTutorText(ai, promptText);
      if (!rawOutput) {
        res.status(502).json({
          error: 'empty_response',
          reply: BATTERY_FALLBACK_MESSAGE,
          category: 'GOI_Y',
        });
        return;
      }

      const parsed = parseTutorResponse(rawOutput);
      res.json({
        reply: parsed.text,
        category: parsed.category,
      });
    } catch (err) {
      console.error('Gemini tutor error:', err instanceof Error ? err.message : err);
      res.status(502).json({
        error: 'upstream_error',
        reply: BATTERY_FALLBACK_MESSAGE,
        category: 'GOI_Y',
      });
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
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Chưa build ứng dụng.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Quán Ăn Siêu Tốc server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
