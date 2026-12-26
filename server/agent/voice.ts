import OpenAI, { toFile } from 'openai';

/**
 * BONUS: Voice speech-to-text transcription (supports English + Hindi/Hinglish).
 * Uses Google Gemini multimodal audio when GEMINI_API_KEY is set, or OpenAI Whisper
 * when OPENAI_API_KEY / LLM_API_KEY is configured.
 */
export async function transcribeAudioBuffer(
  buffer: Buffer,
  filename = 'voice.webm',
  mimeType = 'audio/webm'
): Promise<{ text: string; model: string }> {
  // 1. Google Gemini native audio transcription (no Groq required)
  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_AUDIO_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: 'Transcribe this food delivery voice order accurately (English or Hinglish). Return ONLY the spoken transcript with no extra commentary.',
              },
              {
                inlineData: {
                  mimeType: mimeType || 'audio/webm',
                  data: buffer.toString('base64'),
                },
              },
            ],
          },
        ],
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Gemini audio transcription failed (${resp.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = (data.candidates?.[0]?.content?.parts?.[0]?.text ?? '').trim();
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
