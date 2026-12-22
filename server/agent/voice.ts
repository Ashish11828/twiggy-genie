import OpenAI, { toFile } from 'openai';

/**
 * BONUS: Voice speech-to-text transcription using Groq Whisper (supports English + Hindi/Hinglish).
 */
export async function transcribeAudioBuffer(
  buffer: Buffer,
  filename = 'voice.webm',
  mimeType = 'audio/webm'
): Promise<{ text: string; model: string }> {
  const apiKey = process.env.GROQ_API_KEY || process.env.LLM_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GROQ_API_KEY for voice transcription');
  }
  const baseURL = process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1';
  const model = process.env.LLM_WHISPER_MODEL || 'whisper-large-v3-turbo';

  const client = new OpenAI({ apiKey, baseURL });
  const file = await toFile(buffer, filename, { type: mimeType });
  const res = await client.audio.transcriptions.create({
    file,
    model,
    prompt: 'Twiggy food order in English or Hinglish: biryani, dosa, paneer, jain, spicy, peanut allergy, confirm order.',
  });

  return { text: res.text.trim(), model };
}
