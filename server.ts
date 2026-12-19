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
import { DIAGNOSTIC_TOPIC } from './src/data/diagnosticQuestions';
import type {
  TelemetryLabeledItem,
  TelemetryStatusSummary,
  VerificationResultItem,
} from './src/lib/diagnosticEngine';
import {
  buildDiagnosticReportPrompt,
  DIAGNOSTIC_REPORT_JSON_SCHEMA,
  DIAGNOSTIC_REPORT_SYSTEM_INSTRUCTION,
  parseAndNormalizeAiReport,
} from './src/lib/diagnosticReport';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;
const DIAGNOSTIC_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium'] as const;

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

async function generateDiagnosticReportJson(
  ai: GoogleGenAI,
  promptText: string
): Promise<{ text: string; modelUsed: string } | null> {
  let lastError: unknown = null;

  for (const model of DIAGNOSTIC_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const interaction = await ai.interactions.create({
          model,
          input: promptText,
          system_instruction: DIAGNOSTIC_REPORT_SYSTEM_INSTRUCTION,
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: DIAGNOSTIC_REPORT_JSON_SCHEMA,
          },
          store: false,
        });
        const text = interaction.output_text?.trim();
        if (text) return { text, modelUsed: model };
        return null;
      } catch (err) {
        lastError = err;
        if (attempt === 0 && isRetryableStatus(err)) {
          await sleep(500);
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

  // =========================================================================
  // GEMINI LAYER-2 DIAGNOSTIC REPORT ROUTE
  // =========================================================================

  app.post('/api/diagnostic-report', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const studentName =
        typeof body.studentName === 'string' && body.studentName.trim()
          ? body.studentName.trim().slice(0, 80)
          : 'Học sinh';
      const topic =
        typeof body.topic === 'string' && body.topic.trim()
          ? body.topic.trim().slice(0, 160)
          : DIAGNOSTIC_TOPIC;
      const telemetryLabeled = Array.isArray(body.telemetryLabeled)
        ? (body.telemetryLabeled as TelemetryLabeledItem[])
        : [];
      const verificationResults = Array.isArray(body.verificationResults)
        ? (body.verificationResults as VerificationResultItem[])
        : [];
      const statusSummary = (body.statusSummary ?? {
        MASTERED: 0,
        SLOW_MASTERY: 0,
        SUSPECTED_GUESS: 0,
        COGNITIVE_STRUGGLE: 0,
        CARELESS_RUSH: 0,
      }) as TelemetryStatusSummary;

      if (telemetryLabeled.length === 0) {
        res.status(400).json({
          error: 'invalid_payload',
          message: 'Thiếu dữ liệu chẩn đoán Tầng 1 để phân tích.',
        });
        return;
      }

      const apiKey = resolveGeminiApiKey();
      if (!apiKey) {
        res.status(503).json({
          error: 'missing_api_key',
          message: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ để chạy phân tích AI Tầng 2.',
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const promptText = buildDiagnosticReportPrompt({
        studentName,
        topic,
        labeledItems: telemetryLabeled,
        verificationResults,
        statusSummary,
      });

      const generated = await generateDiagnosticReportJson(ai, promptText);
      if (!generated) {
        res.status(502).json({
          error: 'empty_response',
          message: 'Rô-bốt AI chưa trả về báo cáo phân tích. Vui lòng thử lại sau nhé!',
        });
        return;
      }

      const report = parseAndNormalizeAiReport({
        rawJsonText: generated.text,
        labeledItems: telemetryLabeled,
        modelUsed: generated.modelUsed,
      });

      res.json({ report });
    } catch (err) {
      console.error('Gemini diagnostic report error:', err instanceof Error ? err.message : err);
      const status =
        err && typeof err === 'object' ? (err as { status?: number }).status : undefined;
      if (status === 403 || status === 400) {
        res.status(502).json({
          error: 'api_key_error',
          message: 'Chưa kết nối được dịch vụ phân tích AI. Thầy/cô kiểm tra khóa API trong Settings > Secrets nhé.',
        });
        return;
      }
      if (status === 429) {
        res.status(502).json({
          error: 'quota_exceeded',
          message: 'Hệ thống phân tích AI đang bận, em hoặc thầy/cô bấm thử lại sau giây lát nhé!',
        });
        return;
      }
      res.status(502).json({
        error: 'upstream_error',
        message: 'Chưa tạo được báo cáo AI Tầng 2 lúc này. Vui lòng bấm thử lại sau nhé!',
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
