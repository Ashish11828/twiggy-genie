import OpenAI, { toFile } from 'openai';

/**
 * BONUS: Voice speech-to-text transcription (supports English + Hindi/Hinglish).
 * Uses Google Gemini multimodal audio via OpenAI-compatible Bearer auth when GEMINI_API_KEY is set,
 * or OpenAI Whisper when OPENAI_API_KEY / LLM_API_KEY is configured.
 */
export async function transcribeAudioBuffer(
  buffer: Buffer,
  filename = 'voice.webm',
  mimeType = 'audio/webm'
): Promise<{ text: string; model: string }> {
  // 1. Google Gemini multimodal audio transcription via Bearer auth
  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_AUDIO_MODEL || 'gemini-3.5-flash-lite';
    const format = mimeType.includes('wav')
      ? 'wav'
      : mimeType.includes('mp3') || mimeType.includes('mpeg')
        ? 'mp3'
        : 'webm';
    const resp = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.GEMINI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: 'Transcribe this food delivery voice order accurately (English or Hinglish). Return ONLY the spoken transcript with no extra commentary.',
                },
                {
                  type: 'input_audio',
                  input_audio: {
                    data: buffer.toString('base64'),
                    format,
                  },
                },
              ],
            },
          ],
        }),
      }
    );

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Gemini audio transcription failed (${resp.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = (data.choices?.[0]?.message?.content ?? '').trim();
    return { text, model };
  }

  // 2. OpenAI Whisper (or custom OpenAI-compatible audio transcription endpoint)
  const apiKey = process.env.OPENAI_API_KEY || process.env.LLM_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY or OPENAI_API_KEY for server-side voice transcription');
  }
  const baseURL = process.env.LLM_BASE_URL || 'https://api.openai.com/v1';
  const model = process.env.LLM_WHISPER_MODEL || 'whisper-1';

  const client = new OpenAI({ apiKey, baseURL });
  const file = await toFile(buffer, filename, { type: mimeType });
  const res = await client.audio.transcriptions.create({
    file,
    model,
    prompt: 'Twiggy food order in English or Hinglish: biryani, dosa, paneer, jain, spicy, peanut allergy, confirm order.',
  });

  return { text: res.text.trim(), model };
}
