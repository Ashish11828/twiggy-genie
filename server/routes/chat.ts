import { Router, type Response } from 'express';
import multer from 'multer';
import { type ChatTurnMessage, runGenieTurn } from '../agent/genie.js';
import { transcribeAudioBuffer } from '../agent/voice.js';
import { type AuthenticatedRequest, requireAuth } from '../services/auth.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

export function createChatRouter(): Router {
  const router = Router();

  /**
   * G1: Streaming SSE chat endpoint for Genie with live token deltas,
   * visible MCP tool calls, cart sync, and order-placed events.
   */
  router.post('/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const message = String(req.body?.message ?? '').trim();
    const history = (Array.isArray(req.body?.history) ? req.body.history : []) as ChatTurnMessage[];

    if (!message) {
      res.status(400).json({ error: 'message is required' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      const result = await runGenieTurn(req.user!, history, message, {
        onDelta: (text) => send('delta', { text }),
        onToolStart: (tool) => send('tool_start', tool),
        onToolResult: (trace) => send('tool_result', trace),
        onCartUpdate: (cart) => send('cart_update', cart),
        onOrderPlaced: (order) => send('order_placed', order),
      });

      send('done', result);
    } catch (err) {
      send('error', {
        error: err instanceof Error ? err.message : 'Genie encountered an error',
      });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  /**
   * Non-streaming JSON chat endpoint (convenient for eval scripts and programmatic clients).
   */
  router.post('/chat/sync', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const message = String(req.body?.message ?? '').trim();
    const history = (Array.isArray(req.body?.history) ? req.body.history : []) as ChatTurnMessage[];

    if (!message) {
      res.status(400).json({ error: 'message is required' });
      return;
    }

    try {
      const result = await runGenieTurn(req.user!, history, message);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Genie encountered an error',
      });
    }
  });

  /**
   * BONUS: Voice ordering audio transcription (Gemini multimodal / OpenAI Whisper).
   */
  router.post(
    '/voice/transcribe',
    requireAuth,
    upload.single('audio'),
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.file) {
        res.status(400).json({ error: 'audio file field is required' });
        return;
      }
      try {
        const result = await transcribeAudioBuffer(
          req.file.buffer,
          req.file.originalname || 'voice.webm',
          req.file.mimetype || 'audio/webm'
        );
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Voice transcription failed',
        });
      }
    }
  );

  return router;
}
